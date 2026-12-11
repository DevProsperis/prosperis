import { createClient } from '@supabase/supabase-js'

let cachedWorkingGeminiModel: string | null = null

function getServiceSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )
}

function normalizeKey(val: unknown): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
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

  // Janela de dias do histórico de vendas
  const saleDates = salesList
    .map((s: any) =>
      String(s.sale_date || s.date || s.sold_at || s.data_venda || s.created_at || '').split('T')[0]
    )
    .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()

  let historyWindowDays = 15
  if (saleDates.length >= 2) {
    const firstMs = new Date(`${saleDates[0]}T00:00:00Z`).getTime()
    const lastMs = new Date(`${saleDates[saleDates.length - 1]}T00:00:00Z`).getTime()
    const diff = Math.round((lastMs - firstMs) / (1000 * 60 * 60 * 24)) + 1
    if (diff > 0) historyWindowDays = diff
  }

  // Indexa vendas por qualquer identificador possível (id, sku, código ou nome normalizado)
  const soldByKey = new Map<string, number>()
  let totalRevenue = 0
  let totalUnitsSold = 0

  for (const s of salesList) {
    const qty = Number(s.quantity ?? s.qty ?? s.quantidade ?? s.units ?? s.qtd ?? 0)
    const rev = Number(s.total_amount ?? s.total ?? s.amount ?? s.valor_total ?? s.valor ?? 0)
    totalUnitsSold += qty
    totalRevenue += rev

    const candidateKeys = [
      s.product_id,
      s.item_id,
      s.produto_id,
      s.sku,
      s.product_sku,
      s.code,
      s.codigo,
      s.product_name,
      s.name,
      s.produto,
    ]
    for (const rawKey of candidateKeys) {
      const k = normalizeKey(rawKey)
      if (k) {
        soldByKey.set(k, (soldByKey.get(k) || 0) + qty)
      }
    }
  }

  // Tenta extrair itens já calculados caso existam dentro de latestSim
  const simItemsMap = new Map<string, any>()
  const rawSimArray =
    latestSim?.items ||
    latestSim?.results ||
    latestSim?.simulation_data ||
    latestSim?.products_analysis ||
    latestSim?.data
  if (Array.isArray(rawSimArray)) {
    for (const it of rawSimArray) {
      const k1 = normalizeKey(it.sku || it.SKU || it.code)
      const k2 = normalizeKey(it.name || it.product_name || it.produto)
      if (k1) simItemsMap.set(k1, it)
      if (k2) simItemsMap.set(k2, it)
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

    const simMatch = simItemsMap.get(normalizeKey(sku)) || simItemsMap.get(normalizeKey(name))

    // Busca total vendido por id, sku ou nome
    const totalSold =
      soldByKey.get(normalizeKey(p.id)) ??
      soldByKey.get(normalizeKey(sku)) ??
      soldByKey.get(normalizeKey(name)) ??
      0

    const directCmd = Number(
      simMatch?.cmd ??
        simMatch?.daily_avg ??
        p.cmd ??
        p.daily_avg ??
        p.avg_daily_sales ??
        p.consumo_medio_diario ??
        0
    )

    const cmd = directCmd > 0 ? Number(directCmd.toFixed(2)) : Number((totalSold / historyWindowDays).toFixed(2))
    const ruptureDays =
      simMatch?.rupture_days != null
        ? Number(simMatch.rupture_days)
        : cmd > 0
        ? Math.floor(stock / cmd)
        : null

    const daysToExpire = expDate
      ? Math.ceil(
          (new Date(`${String(expDate).split('T')[0]}T00:00:00Z`).getTime() -
            new Date(`${todayStr}T00:00:00Z`).getTime()) /
            (1000 * 60 * 60 * 24)
        )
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
      simMatch?.suggested_qty != null
        ? Number(simMatch.suggested_qty)
        : cmd > 0 && ruptureDays !== null && ruptureDays <= 30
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

  enrichedProducts.sort((a, b) => (a.ruptureDays ?? 9999) - (b.ruptureDays ?? 9999))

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
DADOS REAIS DA LOJA (${store?.name || 'Estabelecimento'} | Data: ${todayStr} | Lead Time: ${leadTimeDays} dias):
- Total de SKUs: ${enrichedProducts.length}
- Itens CRÍTICOS / RUPTURA IMINENTE (acabam em até ${leadTimeDays + 1} dias ou zerados): ${criticalItems.length}
- Itens em ATENÇÃO (acabam entre ${leadTimeDays + 2} e ${coverageTargetDays} dias): ${attentionItems.length}
- Itens SEM GIRO (parados em estoque sem saída): ${noTurnoverItems.length}
- Itens com VALIDADE PRÓXIMA (vencem em até 30 dias): ${expiringItems.length}
- Vendas registradas: R$ ${totalRevenue.toFixed(2)} (${totalUnitsSold} unidades em ${salesList.length} lançamentos)

INVENTÁRIO PRIORIZADO POR URGÊNCIA:
${lines.join('\n') || 'Nenhum produto cadastrado.'}
`.trim()
}

export async function generateAssistantReply(params: {
  storeId: string
  userMessage: string
  recentHistory: Array<{ role: 'user' | 'assistant'; content: string }>
}): Promise<string> {
  const storeContext = await buildStoreContextSnapshot(params.storeId)

  const systemPrompt = `Você é o Assistente Prosperis, copilo inteligente de estoque e compras da loja.
Regras:
1. Baseie-se SEMPRE nos números de CMD (Consumo Médio Diário), dias para ruptura, status e validade fornecidos abaixo.
2. Responda em português do Brasil, de forma curta, direta e bem organizada com títulos (### ) e listas (- ).
3. Para cada item crítico, informe: Nome (SKU), estoque atual, dias para acabar e sugestão de compra.
4. Destaque alertas de validade curta (<= 30 dias).

${storeContext}`

  const geminiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
    ''
  )
    .replace(/^["']|["']$/g, '')
    .trim()

  const groqKey = (process.env.GROQ_API_KEY || process.env.NEXT_PUBLIC_GROQ_API_KEY || '')
    .replace(/^["']|["']$/g, '')
    .trim()

  const errors: string[] = []

  if (geminiKey) {
    // Prioriza o modelo já validado em cache para resposta imediata (~1.5s)
    const candidateModels = Array.from(
      new Set([
        ...(cachedWorkingGeminiModel ? [cachedWorkingGeminiModel] : []),
        'gemini-3.5-flash-lite',
        'gemini-3.8-flash',
        'gemini-3-flash-preview',
      ])
    )

    const contents = [
      ...params.recentHistory.slice(-6).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: params.userMessage }] },
    ]

    for (const model of candidateModels) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 9000)
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: { temperature: 0.2, maxOutputTokens: 750 },
            }),
          }
        )
        clearTimeout(timer)

        const data = await res.json().catch(() => ({}))
        if (res.ok) {
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
          if (text) {
            cachedWorkingGeminiModel = model
            return text.trim()
          }
        } else {
          errors.push(`Gemini (${model}): ${data?.error?.message || res.status}`)
        }
      } catch (e: any) {
        clearTimeout(timer)
        errors.push(`Gemini (${model}): ${e.name === 'AbortError' ? 'Timeout (9s)' : e.message}`)
      }
    }
  }

  if (groqKey) {
    try {
      const messages = [
        { role: 'system', content: systemPrompt },
        ...params.recentHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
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
          max_tokens: 750,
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
    return 'Nenhuma chave de API configurada no servidor.'
  }

  return `Erro ao consultar IA:\n${errors.join('\n')}`
}
