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

async function discoverAvailableGeminiModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    )
    if (!res.ok) return []
    const data = await res.json().catch(() => ({}))
    const models = Array.isArray(data?.models) ? data.models : []
    return models
      .filter(
        (m: any) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          String(m.name || '').includes('flash')
      )
      .map((m: any) => String(m.name).replace(/^models\//, ''))
  } catch {
    return []
  }
}

export async function generateAssistantReply(params: {
  storeId: string
  userMessage: string
  recentHistory: Array<{ role: 'user' | 'assistant'; content: string }>
}): Promise<string> {
  const storeContext = await buildStoreContextSnapshot(params.storeId)

  const systemPrompt = `Você é o Assistente Prosperis, especialista em gestão de estoque, compras preditivas, prevenção de perdas por validade e uso da plataforma Prosperis.
Responda sempre em português do Brasil, de forma objetiva, prática e amigável, usando os dados reais da loja abaixo.
Se o lojista perguntar algo sobre produtos, vendas, rupturas ou vencimentos que não conste nos dados abaixo, informe com transparência o que consta no cadastro atual e oriente como atualizar no sistema.
Nunca invente valores ou produtos que não estejam no contexto. Use listas curtas e negrito para facilitar a leitura rápida.

${storeContext}`

  const rawGeminiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
    ''
  const geminiKey = rawGeminiKey.replace(/^["']|["']$/g, '').trim()

  const rawGroqKey =
    process.env.GROQ_API_KEY ||
    process.env.NEXT_PUBLIC_GROQ_API_KEY ||
    ''
  const groqKey = rawGroqKey.replace(/^["']|["']$/g, '').trim()

  const errors: string[] = []

  if (geminiKey) {
    const preferredModels = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3-flash-preview']
    const contents = [
      ...params.recentHistory.slice(-8).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: params.userMessage }] },
    ]

    const tryGeminiModel = async (model: string): Promise<string | null> => {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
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

        const data = await res.json().catch(() => ({}))
        if (res.ok) {
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
          if (text) return text.trim()
        } else {
          errors.push(`Gemini (${model}): ${data?.error?.message || res.status}`)
        }
      } catch (e: any) {
        errors.push(`Gemini (${model}): ${e.message}`)
      }
      return null
    }

    for (const model of preferredModels) {
      const reply = await tryGeminiModel(model)
      if (reply) return reply
    }

    // Se nenhum dos modelos preferidos responder, consulta os modelos Flash ativos na chave
    const discovered = await discoverAvailableGeminiModels(geminiKey)
    for (const model of discovered) {
      if (preferredModels.includes(model)) continue
      const reply = await tryGeminiModel(model)
      if (reply) return reply
    }
  }

  if (groqKey) {
    try {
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

      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        const text = data?.choices?.[0]?.message?.content
        if (text) return text.trim()
      } else {
        errors.push(`Groq: ${data?.error?.message || res.status}`)
      }
    } catch (e: any) {
      errors.push(`Groq: ${e.message}`)
    }
  }

  if (!geminiKey && !groqKey) {
    return 'Nenhuma variável de ambiente de IA foi detectada no servidor (GEMINI_API_KEY, GOOGLE_API_KEY ou GROQ_API_KEY).'
  }

  return `A chave de API foi encontrada no servidor, mas o provedor recusou a chamada:\n${errors.join('\n')}`
}
