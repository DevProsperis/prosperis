export interface PredictionItem {
  id: string
  sku: string
  name: string
  category: string
  current_stock: number
  selling_price: number
  batch_number?: string
  expiration_date?: string | null
  simulationTitle: string
  totalSold: number
  cmd: number
  cmdFormatted: string
  daysToRuptureExact: number | null
  daysToRuptureDisplay: number | string
  ruptureDateStr: string | null
  daysUntilOrder: number | null
  recommendedOrderDateStr: string
  orderUrgencyBucket: 'immediate' | 'this_week' | 'planned' | 'no_buy'
  urgencyRank: number | null
  urgencyReason: string
  suggestedOrder: number
  estimatedOrderValue: number
  stockValue: number
  riskStatus: string
  riskBadge: string
  daysToExpire: number | null
  expirationAlert: string | null
}

export interface PredictionSummary {
  items: PredictionItem[]
  immediateBuy: PredictionItem[]
  thisWeekBuy: PredictionItem[]
  plannedBuy: PredictionItem[]
  noBuyOrStagnant: PredictionItem[]
  expiringSoon: PredictionItem[]
  immediateTotalQty: number
  immediateTotalValue: number
  totalSuggestedValue: number
  stagnantCapitalValue: number
  executiveInsights: string[]
}

function addDaysFormatted(days: number): string {
  const now = new Date()
  const target = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + days))
  const dd = String(target.getUTCDate()).padStart(2, '0')
  const mm = String(target.getUTCMonth() + 1).padStart(2, '0')
  const yyyy = target.getUTCFullYear()
  return `${dd}/${mm}/${yyyy}`
}

function formatIsoDateBR(isoDate?: string | null): string | null {
  if (!isoDate) return null
  const clean = String(isoDate).split('T')[0]
  const parts = clean.split('-')
  if (parts.length !== 3) return clean
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

function getDaysUntilDate(isoDate?: string | null): number | null {
  if (!isoDate) return null
  const clean = String(isoDate).split('T')[0]
  const parts = clean.split('-').map(Number)
  if (parts.length !== 3 || !parts[0]) return null
  const expUtc = Date.UTC(parts[0], parts[1] - 1, parts[2])
  const now = new Date()
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.ceil((expUtc - todayUtc) / 86400000)
}

export function buildInventoryPrediction(rawProducts: any[], leadTime: number, purchaseFrequencyDays: number = 30): PredictionSummary {
  const safeFreqDays = purchaseFrequencyDays > 0 ? purchaseFrequencyDays : 30
  const safeLeadTime = leadTime > 0 ? leadTime : 5

  const mapped: PredictionItem[] = rawProducts.map((prod: any) => {
    const totalSold =
      prod.sales_history?.reduce((acc: number, curr: any) => acc + Number(curr.quantity_sold || 0), 0) || 0
    const cmd = totalSold / 15
    const currentStock = Number(prod.current_stock) || 0
    const unitPrice = Number(prod.selling_price) || 0
    const stockValue = currentStock * unitPrice

    const daysToRuptureExact = cmd > 0 ? currentStock / cmd : null
    const daysToRuptureRounded = daysToRuptureExact !== null ? Math.ceil(daysToRuptureExact) : null

    const targetStock = cmd * (safeFreqDays + safeLeadTime)
    const suggestedOrder = cmd > 0 && targetStock > currentStock ? Math.ceil(targetStock - currentStock) : 0
    const estimatedOrderValue = suggestedOrder * unitPrice

    const daysToExpire = getDaysUntilDate(prod.expiration_date)
    const expFormatted = formatIsoDateBR(prod.expiration_date)
    let expirationAlert: string | null = null

    if (daysToExpire !== null) {
      if (daysToExpire < 0) {
        expirationAlert = `Vencido há ${Math.abs(daysToExpire)}d (${expFormatted})`
      } else if (daysToExpire <= 30) {
        expirationAlert = `Vence em ${daysToExpire}d (${expFormatted})`
      }
    }

    let riskStatus = 'Seguro'
    let riskBadge = 'bg-emerald-50 text-emerald-700'
    let orderUrgencyBucket: PredictionItem['orderUrgencyBucket'] = 'planned'
    let daysUntilOrder: number | null = null
    let recommendedOrderDateStr = 'Não necessário'
    let ruptureDateStr: string | null = null
    let urgencyReason = ''

    if (cmd <= 0) {
      riskStatus = 'Sem Giro'
      riskBadge = 'bg-gray-100 text-gray-700 font-semibold'
      orderUrgencyBucket = 'no_buy'
      recommendedOrderDateStr = 'Não comprar'
      urgencyReason =
        currentStock > 0
          ? `Nenhuma saída em 15 dias (${currentStock} un paradas em estoque).`
          : 'Sem estoque e sem histórico de saída.'
    } else if (daysToRuptureExact !== null && daysToRuptureRounded !== null) {
      ruptureDateStr = addDaysFormatted(daysToRuptureRounded)
      daysUntilOrder = Math.floor(daysToRuptureExact) - safeLeadTime

      if (daysToRuptureExact <= safeLeadTime || daysToRuptureRounded <= 7) {
        riskStatus = 'Crítico'
        riskBadge = 'bg-red-50 text-red-700 font-bold'
        orderUrgencyBucket = 'immediate'
        recommendedOrderDateStr =
          daysUntilOrder <= 0 ? 'Comprar Hoje' : `Até ${addDaysFormatted(daysUntilOrder)}`

        if (daysToRuptureExact < safeLeadTime) {
          const uncovered = Math.ceil(safeLeadTime - daysToRuptureExact)
          urgencyReason = `Estoque dura ${daysToRuptureRounded}d e o fornecedor leva ${safeLeadTime}d (${uncovered}d descobertos se não pedir hoje).`
        } else {
          urgencyReason = `Ruptura prevista em ${ruptureDateStr} (${daysToRuptureRounded}d); limite para pedido sem falta.`
        }
      } else if (daysToRuptureRounded <= 15 || (daysUntilOrder !== null && daysUntilOrder <= 7)) {
        riskStatus = 'Atenção'
        riskBadge = 'bg-amber-50 text-amber-700 font-bold'
        orderUrgencyBucket = 'this_week'
        const safeOrderIn = Math.max(1, daysUntilOrder)
        recommendedOrderDateStr = `Até ${addDaysFormatted(safeOrderIn)}`
        urgencyReason = `Cobertura de ${daysToRuptureRounded}d. Emitir pedido em até ${safeOrderIn} dia(s) para cobrir o lead time de ${safeLeadTime}d.`
      } else {
        riskStatus = 'Seguro'
        riskBadge = 'bg-emerald-50 text-emerald-700'
        orderUrgencyBucket = suggestedOrder > 0 ? 'planned' : 'no_buy'
        if (suggestedOrder > 0 && daysUntilOrder !== null) {
          recommendedOrderDateStr = `Por volta de ${addDaysFormatted(daysUntilOrder)}`
          urgencyReason = `Estoque confortável para ${daysToRuptureRounded}d (ruptura estimada em ${ruptureDateStr}).`
        } else {
          recommendedOrderDateStr = `Estoque acima de ${safeFreqDays + safeLeadTime}d`
          urgencyReason = `Cobertura alta (${daysToRuptureRounded}d). Aguardar giro antes de nova compra.`
        }
      }
    }

    return {
      id: prod.id,
      sku: prod.sku,
      name: prod.name,
      category: prod.category,
      current_stock: currentStock,
      selling_price: unitPrice,
      batch_number: prod.batch_number || '',
      expiration_date: prod.expiration_date || null,
      simulationTitle: prod.inventory_simulations?.title || 'Geral',
      totalSold,
      cmd,
      cmdFormatted: cmd.toFixed(2),
      daysToRuptureExact,
      daysToRuptureDisplay: daysToRuptureRounded === null ? 'Sem Vendas' : daysToRuptureRounded,
      ruptureDateStr,
      daysUntilOrder,
      recommendedOrderDateStr,
      orderUrgencyBucket,
      urgencyRank: null,
      urgencyReason,
      suggestedOrder,
      estimatedOrderValue,
      stockValue,
      riskStatus,
      riskBadge,
      daysToExpire,
      expirationAlert,
    }
  })

  // Ordenar por urgência real:
  // 1º: itens com venda (menor cobertura exata primeiro, desempate por maior demanda diária em R$)
  // 2º: itens sem venda no final
  const sorted = [...mapped].sort((a, b) => {
    if (a.daysToRuptureExact === null && b.daysToRuptureExact === null) {
      return b.stockValue - a.stockValue
    }
    if (a.daysToRuptureExact === null) return 1
    if (b.daysToRuptureExact === null) return -1

    const diffDays = a.daysToRuptureExact - b.daysToRuptureExact
    if (Math.abs(diffDays) > 0.05) return diffDays

    const revA = a.cmd * a.selling_price
    const revB = b.cmd * b.selling_price
    return revB - revA
  })

  let rankCounter = 1
  sorted.forEach((item) => {
    if (item.suggestedOrder > 0 && item.daysToRuptureExact !== null) {
      item.urgencyRank = rankCounter++
    }
  })

  const immediateBuy = sorted.filter((i) => i.orderUrgencyBucket === 'immediate' && i.suggestedOrder > 0)
  const thisWeekBuy = sorted.filter((i) => i.orderUrgencyBucket === 'this_week' && i.suggestedOrder > 0)
  const plannedBuy = sorted.filter((i) => i.orderUrgencyBucket === 'planned' && i.suggestedOrder > 0)
  const noBuyOrStagnant = sorted.filter((i) => i.orderUrgencyBucket === 'no_buy' || i.suggestedOrder === 0)
  const expiringSoon = sorted.filter((i) => i.daysToExpire !== null && i.daysToExpire <= 30)

  const immediateTotalQty = immediateBuy.reduce((acc, i) => acc + i.suggestedOrder, 0)
  const immediateTotalValue = immediateBuy.reduce((acc, i) => acc + i.estimatedOrderValue, 0)
  const totalSuggestedValue = sorted.reduce((acc, i) => acc + i.estimatedOrderValue, 0)
  const stagnantCapitalValue = sorted
    .filter((i) => i.cmd <= 0)
    .reduce((acc, i) => acc + i.stockValue, 0)

  // Gerar síntese textual estratégica em português
  const executiveInsights: string[] = []

  if (sorted.length > 0) {
    if (immediateBuy.length > 0) {
      const top1 = immediateBuy[0]
      executiveInsights.push(
        `Prioridade máxima #1: ${top1.name} (${top1.sku}) deve ser o primeiro item do pedido. Restam apenas ${top1.current_stock} un (consumo de ${top1.cmdFormatted} un/dia), com ruptura prevista em ${top1.daysToRuptureDisplay} dia(s) (${top1.ruptureDateStr}). Recomenda-se pedir +${top1.suggestedOrder} un hoje.`
      )
      executiveInsights.push(
        `Pedido imediato consolidado: ${immediateBuy.length} produto(s) estão em zona crítica para o lead time de ${safeLeadTime} dias, somando ${immediateTotalQty} unidades a repor (estimativa de R$ ${immediateTotalValue.toFixed(2)} em valor de venda).`
      )
    } else {
      executiveInsights.push(
        `Nenhum produto apresenta ruptura iminente dentro do prazo de entrega atual de ${safeLeadTime} dias.`
      )
    }

    if (thisWeekBuy.length > 0) {
      const names = thisWeekBuy.map((i) => `${i.name} (${i.recommendedOrderDateStr})`).join(', ')
      executiveInsights.push(
        `Compras programadas para esta semana: ${thisWeekBuy.length} item(ns) precisam de pedido nos próximos 7 dias para evitar falta futura — ${names}.`
      )
    }

    if (expiringSoon.length > 0) {
      const expNames = expiringSoon
        .map((i) => `${i.name} (Lote ${i.batch_number || 'N/I'}, ${i.expirationAlert})`)
        .join('; ')
      executiveInsights.push(
        `Alerta de validade: ${expiringSoon.length} produto(s) vencem em até 30 dias — ${expNames}. Priorize a venda do lote atual e evite compras excessivas antes de girar esse saldo.`
      )
    }

    if (stagnantCapitalValue > 0) {
      executiveInsights.push(
        `Capital parado sem giro: R$ ${stagnantCapitalValue.toFixed(2)} estão imobilizados em produtos sem nenhuma venda nos últimos 15 dias. Não há recomendação de compra para esses SKUs.`
      )
    }
  }

  return {
    items: sorted,
    immediateBuy,
    thisWeekBuy,
    plannedBuy,
    noBuyOrStagnant,
    expiringSoon,
    immediateTotalQty,
    immediateTotalValue,
    totalSuggestedValue,
    stagnantCapitalValue,
    executiveInsights,
  }
}
