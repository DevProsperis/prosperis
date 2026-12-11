export interface BrazilDateParts {
  year: number
  month: number // 1-12
  day: number   // 1-31
}

export interface ScheduleItem {
  reference_month: string
  due_date: string
  amount: number
  status: 'open' | 'waived'
  notes: string
  isProRata: boolean
  daysCharged?: number
  daysInMonth?: number
}

export function getBrazilDateParts(isoString?: string | null): BrazilDateParts {
  const date = isoString ? new Date(isoString) : new Date()
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const formatted = formatter.format(date) // YYYY-MM-DD
  const [y, m, d] = formatted.split('-').map(Number)
  return { year: y, month: m, day: d }
}

export function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate()
}

export function addDaysUTC(parts: BrazilDateParts, daysToAdd: number): BrazilDateParts {
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + daysToAdd))
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  }
}

export function formatISODate(parts: BrazilDateParts): string {
  const y = String(parts.year)
  const m = String(parts.month).padStart(2, '0')
  const d = String(parts.day).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function formatRefMonth(year: number, month1To12: number): string {
  return `${year}-${String(month1To12).padStart(2, '0')}`
}

export function getTrialSummary(createdAtIso?: string | null, monthlyPrice = 97) {
  const createdParts = getBrazilDateParts(createdAtIso)
  const trialEndParts = addDaysUTC(createdParts, 7)
  const daysInFirstMonth = getDaysInMonth(trialEndParts.year, trialEndParts.month)
  const remainingDays = Math.max(0, daysInFirstMonth - trialEndParts.day)
  const firstBillingAmount = Number(((monthlyPrice / daysInFirstMonth) * remainingDays).toFixed(2))

  const todayParts = getBrazilDateParts()
  const todayUtc = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day)
  const endUtc = Date.UTC(trialEndParts.year, trialEndParts.month - 1, trialEndParts.day)
  const diffDays = Math.ceil((endUtc - todayUtc) / (1000 * 60 * 60 * 24))

  return {
    createdAtDate: formatISODate(createdParts),
    trialEndDate: formatISODate(trialEndParts),
    isTrialActive: diffDays > 0,
    daysLeft: Math.max(0, diffDays),
    firstBillingDate: formatISODate(trialEndParts),
    firstBillingRefMonth: formatRefMonth(trialEndParts.year, trialEndParts.month),
    firstBillingAmount,
    daysCharged: remainingDays,
    daysInMonth: daysInFirstMonth,
  }
}

export function buildYearScheduleForUser(params: {
  createdAtIso?: string | null
  targetYear: number
  monthlyPrice: number
  dueDay: number
}): {
  trialEndParts: BrazilDateParts
  firstBillingParts: BrazilDateParts
  firstBillingAmount: number
  firstBillingDays: number
  firstBillingMonthDays: number
  items: ScheduleItem[]
} {
  const createdParts = getBrazilDateParts(params.createdAtIso)
  const trialEndParts = addDaysUTC(createdParts, 7)
  const firstBillingParts = trialEndParts

  // Modelo A: Pró-rata até o fim do mês civil sem contar o dia de término dos 7 dias grátis
  const daysInFirstMonth = getDaysInMonth(firstBillingParts.year, firstBillingParts.month)
  const remainingDays = Math.max(0, daysInFirstMonth - firstBillingParts.day)
  const firstBillingAmount = Number(
    ((params.monthlyPrice / daysInFirstMonth) * remainingDays).toFixed(2)
  )

  const items: ScheduleItem[] = []
  const safeDueDay = Math.min(Math.max(Number(params.dueDay) || 10, 1), 28)

  for (let m = 1; m <= 12; m++) {
    const refMonth = formatRefMonth(params.targetYear, m)

    if (
      params.targetYear < createdParts.year ||
      (params.targetYear === createdParts.year && m < createdParts.month)
    ) {
      continue
    }

    if (params.targetYear === firstBillingParts.year && m === firstBillingParts.month) {
      const dueDateStr = formatISODate(firstBillingParts)
      if (remainingDays === 0 || firstBillingAmount <= 0) {
        items.push({
          reference_month: refMonth,
          due_date: dueDateStr,
          amount: 0,
          status: 'waived',
          notes: 'Período gratuito de 7 dias até o fechamento do mês',
          isProRata: true,
          daysCharged: 0,
          daysInMonth: daysInFirstMonth,
        })
      } else {
        items.push({
          reference_month: refMonth,
          due_date: dueDateStr,
          amount: firstBillingAmount,
          status: 'open',
          notes: `1ª mensalidade proporcional (${remainingDays}/${daysInFirstMonth} dias após 7 dias grátis)`,
          isProRata: true,
          daysCharged: remainingDays,
          daysInMonth: daysInFirstMonth,
        })
      }
      continue
    }

    if (
      params.targetYear === createdParts.year &&
      m === createdParts.month &&
      (firstBillingParts.year > createdParts.year || firstBillingParts.month > createdParts.month)
    ) {
      const lastDay = getDaysInMonth(params.targetYear, m)
      items.push({
        reference_month: refMonth,
        due_date: formatISODate({ year: params.targetYear, month: m, day: lastDay }),
        amount: 0,
        status: 'waived',
        notes: 'Período de teste gratuito (7 dias)',
        isProRata: false,
      })
      continue
    }

    items.push({
      reference_month: refMonth,
      due_date: formatISODate({ year: params.targetYear, month: m, day: safeDueDay }),
      amount: Number(params.monthlyPrice.toFixed(2)),
      status: 'open',
      notes: '',
      isProRata: false,
    })
  }

  return {
    trialEndParts,
    firstBillingParts,
    firstBillingAmount,
    firstBillingDays: remainingDays,
    firstBillingMonthDays: daysInFirstMonth,
    items,
  }
}
