export interface DateParts {
  year: number
  month: number // 1 a 12
  day: number   // 1 a 31
}

export interface MonthlyInvoicePlan {
  reference_month: string // YYYY-MM
  due_date: string        // YYYY-MM-DD
  amount: number
  status: 'open' | 'waived'
  notes: string
  is_proportional: boolean
  billable_days: number
  days_in_month: number
}

export function getBrazilDateParts(isoDate?: string | null): DateParts {
  const date = isoDate ? new Date(isoDate) : new Date()
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
    const [y, m, d] = formatted.split('-').map(Number)
    if (y && m && d) return { year: y, month: m, day: d }
  } catch {
    // fallback UTC
  }
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  }
}

export function addDaysToParts(parts: DateParts, daysToAdd: number): DateParts {
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + daysToAdd))
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  }
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function toYearMonth(parts: { year: number; month: number }): string {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}`
}

export function toDateString(parts: DateParts): string {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

export function getTrialSummary(createdAtIso: string | null | undefined, monthlyPrice: number) {
  const createdParts = getBrazilDateParts(createdAtIso)
  const billingStartParts = addDaysToParts(createdParts, 7)
  const daysInBillingMonth = getDaysInMonth(billingStartParts.year, billingStartParts.month)
  const billableDays = Math.max(1, daysInBillingMonth - billingStartParts.day + 1)
  const proRataAmount = Number(((Number(monthlyPrice || 0) / daysInBillingMonth) * billableDays).toFixed(2))

  return {
    createdParts,
    createdYearMonth: toYearMonth(createdParts),
    createdDateStr: toDateString(createdParts),
    billingStartParts,
    billingStartYearMonth: toYearMonth(billingStartParts),
    billingStartDateStr: toDateString(billingStartParts),
    daysInBillingMonth,
    billableDays,
    proRataAmount,
  }
}

export function buildYearScheduleForUser(params: {
  createdAtIso?: string | null
  targetYear: number
  monthlyPrice: number
  dueDay: number
  singleMonth?: number | null
}): { error?: string; items: MonthlyInvoicePlan[] } {
  const { createdAtIso, targetYear, monthlyPrice, dueDay, singleMonth } = params
  const summary = getTrialSummary(createdAtIso, monthlyPrice)
  const safeDueDay = Math.min(28, Math.max(1, Number(dueDay || 10)))

  if (targetYear < summary.createdParts.year) {
    return {
      error: `O usuário foi cadastrado em ${String(summary.createdParts.month).padStart(2, '0')}/${summary.createdParts.year}. Não é possível gerar mensalidades para anos anteriores.`,
      items: [],
    }
  }

  const startMonth = targetYear === summary.createdParts.year ? summary.createdParts.month : 1
  const months = singleMonth ? [Number(singleMonth)] : Array.from({ length: 12 - startMonth + 1 }, (_, i) => startMonth + i)

  if (singleMonth && targetYear === summary.createdParts.year && Number(singleMonth) < summary.createdParts.month) {
    return {
      error: `Este mês é anterior ao cadastro do usuário (${String(summary.createdParts.month).padStart(2, '0')}/${summary.createdParts.year}).`,
      items: [],
    }
  }

  const items: MonthlyInvoicePlan[] = []

  for (const m of months) {
    const mm = String(m).padStart(2, '0')
    const refMonth = `${targetYear}-${mm}`
    const daysInMonth = getDaysInMonth(targetYear, m)
    const standardDueDate = `${refMonth}-${String(safeDueDay).padStart(2, '0')}`

    // Caso 1: Mês de cadastro, mas os 7 dias de teste grátis cobrem todo o restante deste mês
    if (refMonth === summary.createdYearMonth && refMonth < summary.billingStartYearMonth) {
      items.push({
        reference_month: refMonth,
        due_date: standardDueDate,
        amount: 0,
        status: 'waived',
        notes: 'Período de 7 dias de teste grátis',
        is_proportional: false,
        billable_days: 0,
        days_in_month: daysInMonth,
      })
      continue
    }

    // Caso 2: Primeiro mês efetivo de cobrança (após os 7 dias de teste grátis) -> valor proporcional
    if (refMonth === summary.billingStartYearMonth) {
      const effectiveDueDate =
        standardDueDate < summary.billingStartDateStr ? summary.billingStartDateStr : standardDueDate

      items.push({
        reference_month: refMonth,
        due_date: effectiveDueDate,
        amount: summary.proRataAmount,
        status: 'open',
        notes: `1ª mensalidade proporcional (${summary.billableDays}/${daysInMonth} dias após 7 dias grátis)`,
        is_proportional: summary.billableDays < daysInMonth,
        billable_days: summary.billableDays,
        days_in_month: daysInMonth,
      })
      continue
    }

    // Caso 3: Meses subsequentes integrais
    items.push({
      reference_month: refMonth,
      due_date: standardDueDate,
      amount: Number(Number(monthlyPrice || 0).toFixed(2)),
      status: 'open',
      notes: '',
      is_proportional: false,
      billable_days: daysInMonth,
      days_in_month: daysInMonth,
    })
  }

  return { items }
}
