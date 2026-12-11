import { createClient } from '@supabase/supabase-js'
import { buildInventoryPrediction } from './prediction'

let cachedWorkingGeminiModel: string | null = null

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

  const [{ data: store }, { data: products }, { data: latestSim }] = await Promise.all([
    supabase.from('stores').select('*').eq('id', storeId).maybeSingle(),
    supabase
      .from('products')
      .select('*, sales_history(quantity_sold), inventory_simulations(title)')
      .eq('store_id', storeId),
    supabase
      .from('inventory_simulations')
      .select('lead_time_days, title')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const rawProducts = products || []
  const leadTime = Number(latestSim?.lead_time_days ?? store?.lead_time_days ?? 5)
  const summary = buildInventoryPrediction(rawProducts, leadTime)

  const formatItem = (it: any) => {
    const rank = it.urgencyRank ? `#${it.urgencyRank}` : 'Sem Rank'
    const exp = it.expirationAlert ? ` | Alerta Validade: ${it.expirationAlert}` : it.expiration_date ? ` | Validade: ${it.expiration_date}` : ''
    return `- [${rank} | ${it.riskStatus}] ${it.name} (${it.sku}): Estoque ${it.current_stock} un | CMD: ${it.cmdFormatted} un/dia | Ruptura: ${it.daysToRuptureDisplay} dias${it.ruptureDateStr ? ` (${it.ruptureDateStr})` : ''} | Quando pedir: ${it.recommendedOrderDateStr} | Sugestão compra: +${it.suggestedOrder} un (R$ ${it.estimatedOrderValue.toFixed(2)})${exp} — Motivo: ${it.urgencyReason}`
  }

  return `
DADOS REAIS E OFICIAIS DA LOJA (${store?.name || 'Estabelecimento'} | Data: ${todayStr} | Lead Time: ${leadTime} dias):
- Total de SKUs analisados: ${summary.items.length}
- Comprar Hoje / Zona Crítica (${summary.immediateBuy.length} itens | Total a pedir: ${summary.immediateTotalQty} un | Valor venda estimado: R$ ${summary.immediateTotalValue.toFixed(2)})
- Programar Compra Esta Semana (${summary.thisWeekBuy.length} itens)
- Compra Futura / Estoque Seguro (${summary.plannedBuy.length} itens)
- Sem Giro / Não Comprar (${summary.noBuyOrStagnant.length} itens | Capital parado sem giro: R$ ${summary.stagnantCapitalValue.toFixed(2)})
- Alertas de Validade <= 30 dias (${summary.expiringSoon.length} itens)

SÍNTESE EXECUTIVA DO SISTEMA:
${summary.executiveInsights.map((ins) => `- ${ins}`).join('\n') || 'Sem insights gerados.'}

LISTA COMPLETA PRIORIZADA POR URGÊNCIA:
${summary.items.map(formatItem).join('\n') || 'Nenhum produto cadastrado.'}
`.trim()
}

export async function generateAssistantReply(params: {
  storeId: string
  userMessage: string
  recentHistory: Array<{ role: 'user' | 'assistant'; content: string }>
}): Promise<string> {
  const storeContext = await buildStoreContextSnapshot(params.storeId)

  const systemPrompt = `Você é o Assistente Prosperis, copilo inteligente de estoque e compras da loja.
Regras obrigatórias de formatação e precisão:
1. Use EXCLUSIVAMENTE os números exatos dos dados abaixo.
2. Responda em português do Brasil, de forma curta, executiva e visualmente limpa.
3. Use títulos curtos com "### " para separar seções (ex: ### Itens Críticos — Comprar Hoje).
4. Sempre que listar produtos, coloque CADA PRODUTO EM UMA ÚNICA LINHA usando exatamente este padrão com barras verticais:
   - ITEM | #1 | Crítico | Antipulgas Mastigável 10 a 20kg (PET-003) | Estoque: 6 un | Ruptura: 4 dias (15/12/2026) | Pedir: Comprar Hoje | Sugestão: +50 un | Validade: OK
   (Se houver alerta de validade <= 30 dias, substitua "Validade: OK" por "Vence em 17d (28/12/2026)").
5. Nunca use asteriscos simples (*texto*) para itálico e nunca quebre um mesmo produto em vários tópicos.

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
              generationConfig: { temperature: 0.15, maxOutputTokens: 750 },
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
          temperature: 0.15,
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
