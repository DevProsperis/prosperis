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
  const now = new Date()
  const todayStr = now.toISOString().split('T')[0]

  const [
    { data: store },
    { data: products },
    { data: sales },
    { data: simulations },
  ] = await Promise.all([
    supabase.from('stores').select('*').eq('id', storeId).maybeSingle(),
    supabase.from('products').select('*').eq('store_id', storeId).limit(250),
    supabase.from('sales_history').select('*').eq('store_id', storeId).limit(2000),
    supabase
      .from('inventory_simulations')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(1),
  ])

  const prodList = products || []
  const salesList = sales || []
  const latestSim = simulations?.[0] || null

  const leadTimeDays = Number(latestSim?.lead_time_days ?? store?.lead_time_days ?? 5)
  const coverageTargetDays = Number(latestSim?.coverage_days ?? 15)

  // Descobre a janela de dias do histórico de vendas para calcular o CMD real
  const saleDates = salesList
    .map((s: any) => String(s.sale_date || s.date || s.created_at || '').split('T')[0])
    .filter((d: string) => d.length === 10)
    .sort()

  let historyWindowDays = 15
  if (saleDates.length >= 2) {
    const firstMs = new Date(`${saleDates[0]}T00:00:00Z`).getTime()
    const lastMs = new Date(`${saleDates[saleDates.length - 1]}T00:00:00Z`).getTime()
    const diff = Math.round((lastMs - firstMs) / (1000 * 60 * 60 * 24)) + 1
    if (diff > 0) historyWindowDays = diff
  }

  // Soma quantidade vendida por product_id ou sku
  const soldByProductId = new Map<string, number>()
  const soldBySku = new Map<string, number>()
  let totalRevenue = 0
  let totalUnitsSold = 0

  for (const s of salesList) {
    const qty = Number(s.quantity ?? s.qty ?? s.quantidade ?? 0)
    const rev = Number(s.total_amount ?? s.total ?? s.amount ?? s.valor ?? 0)
    totalUnitsSold += qty
    totalRevenue += rev
    if (s.product_id) {
      soldByProductId.set(String(s.product_id), (soldByProductId.get(String(s.product_id)) || 0) + qty)
    }
    if (s.sku) {
      soldBySku.set(String(s.sku).toLowerCase(), (soldBySku.get(String(s.sku).toLowerCase()) || 0) + qty)
    }
  }

  const enrichedProducts = prodList.map((p: any) => {
    const name = p.name || p.product_name || p.title || p.descricao || 'Produto sem nome'
    const sku = p.sku || p.code || p.codigo || 'S/N'
    const stock = Number(p.current_stock ?? p.stock ?? p.quantity ?? p.estoque ?? p.saldo ?? 0)
    const expDate = p.expiration_date || p.expiry_date || p.validade || p.due_date || null
    const unit = p.unit || p.unidade || 'un'
    const cost = Number(p.cost_price ?? p.cost ?? p.custo ?? 0)
    const price = Number(p.sale_price ?? p.price ?? p.preco ?? 0)

    const totalSold =
      (p.id ? soldByProductId.get(String(p.id)) : undefined) ??
      (sku !== 'S/N' ? soldBySku.get(String(sku).toLowerCase()) : undefined) ??
      0

    const cmd = Number((totalSold / historyWindowDays).toFixed(2))
    const ruptureDays = cmd > 0 ? Math.floor(stock / cmd) : null
    const daysToExpire = expDate
      ? Math.ceil((new Date(`${String(expDate).split('T')[0]}T00:00:00Z`).getTime() - new Date(`${todayStr}T00:00:00Z`).getTime()) / (1000 * 60 * 60 * 24))
      : null

    let urgency = 'Seguro'
    if (stock <= 0) {
      urgency = 'Zerado'
    } else if (cmd === 0) {
      urgency = 'Sem Giro'
    } else if (ruptureDays !== null && ruptureDays <= leadTimeDays + 1) {
      urgency = 'Crítico (Comprar Hoje)'
    } else if (ruptureDays !== null && ruptureDays <= coverageTargetDays) {
      urgency = 'Atenção (Programar Compra)'
    }

    const suggestedBuy =
      cmd > 0 && ruptureDays !== null && ruptureDays <= 30
        ? Math.max(0, Math.ceil(cmd * (coverageTargetDays + leadTimeDays) - stock))
        : 0

    return {
      name,
      sku,
      stock,
      unit,
      cmd,
      ruptureDays,
      urgency,
      suggestedBuy,
      expDate: expDate ? String(expDate).split('T')[0] : null,
      daysToExpire,
      cost,
      price,
    }
  })

  // Ordena por menor cobertura primeiro
  enrichedProducts.sort((a, b) => {
    const dA = a.ruptureDays ?? 9999
    const dB = b.ruptureDays ?? 9999
    return dA - dB
  })

  const criticalItems = enrichedProducts.filter(
    (p) => p.urgency === 'Zerado' || p.urgency.startsWith('Crítico')
  )
  const attentionItems = enrichedProducts.filter((p) => p.urgency.startsWith('Atenção'))
  const noTurnoverItems = enrichedProducts.filter((p) => p.urgency === 'Sem Giro' && p.stock > 0)
  const expiringItems = enrichedProducts.filter(
    (p) => p.daysToExpire !== null && p.daysToExpire <= 30 && p.stock > 0
  )

  const lines = enrichedProducts.map((p) => {
    const cob = p.ruptureDays !== null ? `${p.ruptureDays} dias` : 'Sem vendas'
    const exp = p.expDate ? ` | Validade: ${p.expDate} (${p.daysToExpire}d)` : ''
    const sug = p.suggestedBuy > 0 ? ` | Sugestão compra: +${p.suggestedBuy} ${p.unit}` : ''
    return `- [${p.urgency}] ${p.name} (${p.sku}): Estoque ${p.stock} ${p.unit} | CMD: ${p.cmd}/dia | Ruptura em: ${cob}${sug}${exp}`
  })

  return `
DADOS REAIS E CALCULADOS DA LOJA (${store?.name || 'Estabelecimento'} | Data: ${todayStr} | Lead Time: ${leadTimeDays} dias | Janela histórico vendas: ${historyWindowDays} dias):
- Total de SKUs: ${enrichedProducts.length}
- Itens CRÍTICOS / RUPTURA IMINENTE (acabam em até ${leadTimeDays + 1} dias ou zerados): ${criticalItems.length}
- Itens em ATENÇÃO (acabam entre ${leadTimeDays + 2} e ${coverageTargetDays} dias): ${attentionItems.length}
- Itens SEM GIRO (parados em estoque sem saída): ${noTurnoverItems.length}
- Itens com VALIDADE PRÓXIMA (vencem em até 30 dias): ${expiringItems.length}
- Resumo de vendas registradas: R$ ${totalRevenue.toFixed(2)} (${totalUnitsSold} unidades vendidas)

INVENTÁRIO COMPLETO PRIORIZADO POR URGÊNCIA:
${lines.join('\n') || 'Nenhum produto cadastrado.'}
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

  const systemPrompt = `Você é o Assistente Prosperis, copilo inteligente de estoque e compras da loja.
Regras de resposta:
1. Baseie-se SEMPRE nos cálculos de CMD (Consumo Médio Diário), dias para ruptura, status (Crítico, Atenção, Sem Giro) e validade fornecidos abaixo — nunca diga que "está tudo bem" se houver itens Críticos ou em Atenção.
2. Responda em português do Brasil de forma limpa, escaneável e direta, usando títulos curtos em negrito e listas com marcadores simples (- ).
3. Sempre mostre para cada item crítico: Nome (SKU), estoque atual, em quantos dias vai acabar e a sugestão de compra.
4. Destaque alertas de validade curta (menos de 30 dias) com recomendação prática (ex: fracionar compra ou fazer promoção).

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
              generationConfig: { temperature: 0.2, maxOutputTokens: 1000 },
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
          temperature: 0.2,
          max_tokens: 1000,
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
    return 'Nenhuma variável de ambiente de IA foi detectada no servidor.'
  }

  return `Erro na chamada da IA:\n${errors.join('\n')}`
}
