import { createClient } from '@supabase/supabase-js'

function getServiceSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )
}

export async function buildStoreContextSnapshot(storeId: string): Promise<string> {
  const supabase = getServiceSupabase()
  const todayStr = new Date().toISOString().split('T')[0]
  const in15Days = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  const last30Days = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

  const [
    { data: store },
    { data: products },
    { data: sales },
    { data: simulations },
  ] = await Promise.all([
    supabase.from('stores').select('id, name, cnpj, segment').eq('id', storeId).maybeSingle(),
    supabase
      .from('products')
      .select('id, name, sku, category, current_stock, min_stock, cost_price, sale_price, expiration_date, unit')
      .eq('store_id', storeId)
      .limit(150),
    supabase
      .from('sales_history')
      .select('product_id, quantity, total_amount, sale_date')
      .eq('store_id', storeId)
      .gte('sale_date', last30Days)
      .order('sale_date', { ascending: false })
      .limit(300),
    supabase
      .from('inventory_simulations')
      .select('created_at, summary, total_suggested_cost')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(1),
  ])

  const prodList = products || []
  const salesList = sales || []

  const zeroStock = prodList.filter((p: any) => Number(p.current_stock || 0) <= 0)
  const lowStock = prodList.filter(
    (p: any) =>
      Number(p.current_stock || 0) > 0 &&
      Number(p.min_stock || 0) > 0 &&
      Number(p.current_stock || 0) <= Number(p.min_stock || 0)
  )
  const expiringSoon = prodList.filter(
    (p: any) => p.expiration_date && p.expiration_date >= todayStr && p.expiration_date <= in15Days
  )
  const expired = prodList.filter(
    (p: any) => p.expiration_date && p.expiration_date < todayStr && Number(p.current_stock || 0) > 0
  )

  const totalRevenue30d = salesList.reduce((acc: number, s: any) => acc + Number(s.total_amount || 0), 0)
  const totalUnits30d = salesList.reduce((acc: number, s: any) => acc + Number(s.quantity || 0), 0)

  const catalogLines = prodList.slice(0, 60).map((p: any) => {
    const exp = p.expiration_date ? ` | Validade: ${p.expiration_date}` : ''
    return `- ${p.name} (SKU: ${p.sku || 'S/N'}): Estoque ${p.current_stock ?? 0} ${p.unit || 'un'} (Mín: ${p.min_stock ?? 0}) | Custo R$ ${Number(p.cost_price || 0).toFixed(2)} | Venda R$ ${Number(p.sale_price || 0).toFixed(2)}${exp}`
  })

  return `
DADOS REAIS DA LOJA (${store?.name || 'Estabelecimento'} | CNPJ: ${store?.cnpj || 'N/I'} | Data atual: ${todayStr}):
- Total de SKUs cadastrados: ${prodList.length}
- Produtos ZERADOS em estoque (${zeroStock.length}): ${zeroStock.map((p: any) => p.name).join(', ') || 'Nenhum'}
- Produtos ABAIXO DO MÍNIMO (${lowStock.length}): ${lowStock.map((p: any) => `${p.name} (${p.current_stock}/${p.min_stock})`).join(', ') || 'Nenhum'}
- Produtos VENCIDOS com saldo (${expired.length}): ${expired.map((p: any) => `${p.name} (venceu ${p.expiration_date})`).join(', ') || 'Nenhum'}
- Produtos VENCENDO nos próximos 15 dias (${expiringSoon.length}): ${expiringSoon.map((p: any) => `${p.name} (${p.expiration_date}, qtd ${p.current_stock})`).join(', ') || 'Nenhum'}
- Vendas nos últimos 30 dias: R$ ${totalRevenue30d.toFixed(2)} (${totalUnits30d} unidades em ${salesList.length} registros)
- Última simulação de compras: ${simulations?.[0] ? `Gerada em ${String(simulations[0].created_at).split('T')[0]}, custo estimado R$ ${Number(simulations[0].total_suggested_cost || 0).toFixed(2)}` : 'Nenhuma simulação salva ainda'}

AMOSTRA DO CATÁLOGO DE PRODUTOS (até 60 itens):
${catalogLines.join('\n') || 'Nenhum produto cadastrado ainda.'}
`.trim()
}

export async function generateAssistantReply(params: {
  storeId: string
  userMessage: string
  recentHistory: Array<{ role: 'user' | 'assistant'; content: string }>
}): Promise<string> {
  const storeContext = await buildStoreContextSnapshot(params.storeId)

  const systemPrompt = `Você é o Assistente Prosperis, um especialista em gestão de estoque, compras preditivas, prevenção de perdas por validade e uso da plataforma Prosperis.
Responda sempre em português do Brasil, de forma objetiva, prática e amigável, usando os dados reais da loja abaixo.
Se o lojista perguntar algo sobre produtos, vendas, rupturas ou vencimentos que não conste nos dados abaixo, informe com transparência o que consta no cadastro atual e oriente como atualizar no sistema (ex.: aba Estoque, Vendas ou Importação de Planilha).
Nunca invente valores ou produtos que não estejam no contexto. Use listas curtas e negrito para facilitar a leitura rápida.

${storeContext}`

  const geminiKey = process.env.GEMINI_API_KEY
  const groqKey = process.env.GROQ_API_KEY

  if (geminiKey) {
    const contents = [
      ...params.recentHistory.slice(-8).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: params.userMessage }] },
    ]

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.3, maxOutputTokens: 900 },
        }),
      }
    )

    if (res.ok) {
      const data = await res.json()
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
      if (text) return text.trim()
    }
  }

  if (groqKey) {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...params.recentHistory.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: params.userMessage },
    ]

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqKey}`,
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages,
        temperature: 0.3,
        max_tokens: 900,
      }),
    })

    if (res.ok) {
      const data = await res.json()
      const text = data?.choices?.[0]?.message?.content
      if (text) return text.trim()
    }
  }

  return 'O serviço de IA ainda não está com a chave de API configurada no servidor (GEMINI_API_KEY ou GROQ_API_KEY). Avise o administrador da plataforma para ativar o assistente.'
}
