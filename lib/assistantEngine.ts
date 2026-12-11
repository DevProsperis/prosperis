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

  const [
    { data: store },
    { data: products },
    { data: sales },
    { data: simulations },
  ] = await Promise.all([
    supabase.from('stores').select('*').eq('id', storeId).maybeSingle(),
    supabase.from('products').select('*').eq('store_id', storeId).limit(200),
    supabase.from('sales_history').select('*').eq('store_id', storeId).limit(400),
    supabase
      .from('inventory_simulations')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(3),
  ])

  const prodList = products || []
  const salesList = sales || []
  const simList = simulations || []

  // Normaliza campos independentemente do nome exato da coluna no Supabase
  const normalizedProducts = prodList.map((p: any) => {
    const name = p.name || p.product_name || p.title || p.descricao || 'Produto sem nome'
    const sku = p.sku || p.code || p.codigo || 'S/N'
    const stock = Number(p.current_stock ?? p.stock ?? p.quantity ?? p.estoque ?? p.saldo ?? 0)
    const minStock = Number(p.min_stock ?? p.minimum_stock ?? p.estoque_minimo ?? 0)
    const expDate = p.expiration_date || p.expiry_date || p.validade || p.due_date || null
    const cost = Number(p.cost_price ?? p.cost ?? p.custo ?? 0)
    const price = Number(p.sale_price ?? p.price ?? p.preco ?? 0)
    const unit = p.unit || p.unidade || 'un'
    return { name, sku, stock, minStock, expDate, cost, price, unit }
  })

  // Extrai também os itens calculados da última simulação (Prioridade, Ruptura, CMD, Sugestão de Compra)
  let simulationItemsText = 'Nenhuma simulação de compras encontrada.'
  if (simList.length > 0) {
    const latestSim = simList[0]
    const rawItems =
      latestSim.items ||
      latestSim.results ||
      latestSim.simulation_data ||
      latestSim.products_analysis ||
      latestSim.data ||
      null

    if (Array.isArray(rawItems) && rawItems.length > 0) {
      simulationItemsText = rawItems
        .slice(0, 50)
        .map((it: any, idx: number) => {
          const itName = it.name || it.product_name || it.produto || `Item ${idx + 1}`
          const itSku = it.sku || it.SKU || ''
          const itStock = it.current_stock ?? it.stock ?? it.estoque ?? '-'
          const itCmd = it.cmd ?? it.daily_avg ?? it.avg_daily_sales ?? '-'
          const itDays = it.days_until_stockout ?? it.rupture_days ?? it.cobertura ?? '-'
          const itSuggested = it.suggested_qty ?? it.suggested_purchase ?? it.sugestao ?? '-'
          const itStatus = it.urgency || it.status || ''
          const itExp = it.expiration_date || it.validade || ''
          return `- [${itStatus || `#${idx + 1}`}] ${itName} (${itSku}): Estoque ${itStock} un | CMD: ${itCmd} | Cobertura/Ruptura: ${itDays} dias | Sugestão compra: ${itSuggested} un${itExp ? ` | Validade: ${itExp}` : ''}`
        })
        .join('\n')
    } else {
      simulationItemsText = `Simulação registrada em ${String(latestSim.created_at).split('T')[0]}: ${JSON.stringify(latestSim).slice(0, 2500)}`
    }
  }

  const zeroStock = normalizedProducts.filter((p) => p.stock <= 0)
  const lowStock = normalizedProducts.filter((p) => p.stock > 0 && p.minStock > 0 && p.stock <= p.minStock)

  const catalogLines = normalizedProducts.slice(0, 80).map((p) => {
    const exp = p.expDate ? ` | Validade: ${p.expDate}` : ''
    return `- ${p.name} (SKU: ${p.sku}): Estoque ${p.stock} ${p.unit} (Mín: ${p.minStock}) | Custo R$ ${p.cost.toFixed(2)} | Venda R$ ${p.price.toFixed(2)}${exp}`
  })

  const totalSalesQty = salesList.reduce((acc: number, s: any) => acc + Number(s.quantity ?? s.qty ?? s.quantidade ?? 0), 0)
  const totalSalesVal = salesList.reduce((acc: number, s: any) => acc + Number(s.total_amount ?? s.total ?? s.amount ?? s.valor ?? 0), 0)

  return `
DADOS REAIS DA LOJA (${store?.name || 'Estabelecimento'} | CNPJ: ${store?.cnpj || 'N/I'} | Data atual: ${todayStr}):
- Total de produtos cadastrados na tabela products: ${normalizedProducts.length}
- Produtos com estoque ZERADO (${zeroStock.length}): ${zeroStock.map((p) => `${p.name} (${p.sku})`).join(', ') || 'Nenhum'}
- Produtos abaixo do estoque mínimo cadastrado (${lowStock.length}): ${lowStock.map((p) => `${p.name} (${p.stock}/${p.minStock})`).join(', ') || 'Nenhum'}
- Registros no histórico de vendas (sales_history): ${salesList.length} vendas (${totalSalesQty} unidades, R$ ${totalSalesVal.toFixed(2)})

ÚLTIMA ANÁLISE / SIMULAÇÃO DE COMPRA E RUPTURA (INVENTÁRIO PRIORIZADO):
${simulationItemsText}

CATÁLOGO COMPLETO DE PRODUTOS (tabela products):
${catalogLines.join('\n') || 'Nenhum registro na tabela products.'}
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
Considere tanto a tabela de produtos quanto os dados da Última Análise / Simulação de Compra e Ruptura (itens com status Crítico, Atenção, cobertura em dias, CMD e datas de validade).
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
