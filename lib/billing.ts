export type PlanId = 'Basic' | 'Pro' | 'Avançado'

export interface PlanConfig {
  id: PlanId
  name: string
  monthlyPrice: number
  maxSimulations: number | null
  maxProductsPerSim: number | null
  hasAiAssistant: boolean
  description: string
}

export const PLANS: Record<PlanId, PlanConfig> = {
  Basic: {
    id: 'Basic',
    name: 'Basic',
    monthlyPrice: 49.9,
    maxSimulations: 4,
    maxProductsPerSim: 150,
    hasAiAssistant: false,
    description: 'Para lojas de bairro iniciando o controle preditivo',
  },
  Pro: {
    id: 'Pro',
    name: 'Pro',
    monthlyPrice: 59.9,
    maxSimulations: 20,
    maxProductsPerSim: 500,
    hasAiAssistant: true,
    description: 'Para agropecuárias e pet shops em crescimento',
  },
  Avançado: {
    id: 'Avançado',
    name: 'Avançado',
    monthlyPrice: 69.9,
    maxSimulations: null,
    maxProductsPerSim: null,
    hasAiAssistant: true,
    description: 'Operações de alto giro com simulações e produtos ilimitados',
  },
}

export function sanitizeDigits(value: string): string {
  return (value || '').replace(/\D/g, '')
}

export function formatCpfCnpj(value: string): string {
  const digits = sanitizeDigits(value).slice(0, 14)
  if (digits.length <= 11) {
    return digits
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

export function isValidCPF(cpfRaw: string): boolean {
  const cpf = sanitizeDigits(cpfRaw)
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false

  let sum = 0
  for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i)
  let rev = 11 - (sum % 11)
  if (rev === 10 || rev === 11) rev = 0
  if (rev !== Number(cpf[9])) return false

  sum = 0
  for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i)
  rev = 11 - (sum % 11)
  if (rev === 10 || rev === 11) rev = 0
  return rev === Number(cpf[10])
}

export function isValidCNPJ(cnpjRaw: string): boolean {
  const cnpj = sanitizeDigits(cnpjRaw)
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false

  const calcDigit = (base: string, weights: number[]) => {
    const sum = base.split('').reduce((acc, digit, idx) => acc + Number(digit) * weights[idx], 0)
    const mod = sum % 11
    return mod < 2 ? 0 : 11 - mod
  }

  const d1 = calcDigit(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  if (d1 !== Number(cnpj[12])) return false

  const d2 = calcDigit(cnpj.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return d2 === Number(cnpj[13])
}

export function isValidCpfOrCnpj(value: string): boolean {
  const digits = sanitizeDigits(value)
  if (digits.length === 11) return isValidCPF(digits)
  if (digits.length === 14) return isValidCNPJ(digits)
  return false
}

export interface BrazilDateParts {
  year: number
  month: number // 1..12
  day: number   // 1..31
  isoDate: string
}

export function getBrazilDateParts(dateInput?: string | Date | null): BrazilDateParts {
  const base = dateInput ? new Date(dateInput) : new Date()
  const br = new Date(base.getTime() - 3 * 60 * 60 * 1000)
  const year = br.getUTCFullYear()
  const month = br.getUTCMonth() + 1
  const day = br.getUTCDate()
  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return { year, month, day, isoDate }
}

export interface ProRataCalculation {
  plan: PlanConfig
  referenceDate: Date
  endOfMonthDate: Date
  daysInMonth: number
  remainingDays: number
  amountToPay: number
  isFullMonth: boolean
  label: string
}

export function calculateCurrentMonthProRata(
  planId: PlanId | string,
  referenceDate: Date = new Date()
): ProRataCalculation {
  const normalizedKey = (Object.keys(PLANS) as PlanId[]).find(
    (k) => k.toLowerCase() === String(planId || '').toLowerCase()
  ) || 'Basic'
  const plan = PLANS[normalizedKey]

  const br = new Date(referenceDate.getTime() - 3 * 60 * 60 * 1000)
  const year = br.getUTCFullYear()
  const monthIdx = br.getUTCMonth()
  const currentDay = br.getUTCDate()

  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate()
  const endOfMonthDate = new Date(Date.UTC(year, monthIdx, daysInMonth, 23, 59, 59))

  const remainingDays = Math.max(1, daysInMonth - currentDay + 1)
  const isFullMonth = currentDay === 1

  const rawAmount = isFullMonth
    ? plan.monthlyPrice
    : (plan.monthlyPrice * remainingDays) / daysInMonth

  const amountToPay = Number(rawAmount.toFixed(2))
  const label = isFullMonth
    ? `Mensalidade integral (${daysInMonth} dias do mês)`
    : `Proporcional aos ${remainingDays} dias restantes de ${daysInMonth} dias no mês`

  return {
    plan,
    referenceDate,
    endOfMonthDate,
    daysInMonth,
    remainingDays,
    amountToPay,
    isFullMonth,
    label,
  }
}

export function calculateMidMonthUpgradeDiff(
  currentPlanId: PlanId | string,
  newPlanId: PlanId | string,
  referenceDate: Date = new Date()
): number {
  const currentCalc = calculateCurrentMonthProRata(currentPlanId, referenceDate)
  const newCalc = calculateCurrentMonthProRata(newPlanId, referenceDate)
  const diff = newCalc.amountToPay - currentCalc.amountToPay
  return diff > 0 ? Number(diff.toFixed(2)) : 0
}

export interface ScheduleItem {
  reference_month: string
  due_date: string
  amount: number
  status: 'open' | 'paid'
  notes: string
}

/**
 * Modelo Pré-Pago por Mês Corrente + 7 Dias Grátis no 1º Cadastro:
 * - Os 7 primeiros dias após o cadastro são gratuitos (se elegível ao trial).
 * - No 8º dia (fim do teste), vence a cobrança proporcional aos dias restantes do mês corrente.
 * - Nos meses seguintes, vence no dia 01 referente ao mês que o lojista vai utilizar.
 */
export function buildYearScheduleForUser(params: {
  createdAtIso?: string
  targetYear: number
  monthlyPrice: number
  dueDay?: number
  hasTrial?: boolean
  singleMonth?: number | null
}): { items: ScheduleItem[]; trialEndsAtIso: string | null; error?: string } {
  const { createdAtIso, targetYear, monthlyPrice, hasTrial = true, singleMonth = null } = params
  const createdDate = createdAtIso ? new Date(createdAtIso) : new Date()
  const billingStartDate = hasTrial
    ? new Date(createdDate.getTime() + 7 * 24 * 60 * 60 * 1000)
    : createdDate

  const startParts = getBrazilDateParts(billingStartDate)
  const items: ScheduleItem[] = []

  if (startParts.year > targetYear) {
    return { items, trialEndsAtIso: hasTrial ? billingStartDate.toISOString() : null }
  }

  const firstMonth = startParts.year === targetYear ? startParts.month : 1

  for (let m = firstMonth; m <= 12; m++) {
    if (singleMonth && m !== Number(singleMonth)) continue
    const refMonth = `${targetYear}-${String(m).padStart(2, '0')}`
    const daysInMonth = new Date(Date.UTC(targetYear, m, 0)).getUTCDate()

    if (startParts.year === targetYear && m === startParts.month) {
      const remainingDays = Math.max(1, daysInMonth - startParts.day + 1)
      const isFull = startParts.day === 1
      const proRata = isFull
        ? monthlyPrice
        : Number(((monthlyPrice * remainingDays) / daysInMonth).toFixed(2))

      const dueDate = `${targetYear}-${String(m).padStart(2, '0')}-${String(startParts.day).padStart(2, '0')}`
      const trialNote = hasTrial
        ? `Após 7 dias grátis: proporcional de ${remainingDays}/${daysInMonth} dias do mês corrente`
        : `Ativação sem novo teste grátis: proporcional de ${remainingDays}/${daysInMonth} dias do mês corrente`

      items.push({
        reference_month: refMonth,
        due_date: dueDate,
        amount: proRata,
        status: 'open',
        notes: trialNote,
      })
    } else {
      // Cobrança antecipada no dia 01 referente ao mês corrente que será utilizado
      items.push({
        reference_month: refMonth,
        due_date: `${targetYear}-${String(m).padStart(2, '0')}-01`,
        amount: Number(monthlyPrice.toFixed(2)),
        status: 'open',
        notes: 'Mensalidade antecipada referente ao mês corrente',
      })
    }
  }

  return {
    items,
    trialEndsAtIso: hasTrial ? billingStartDate.toISOString() : null,
  }
}

export function getTrialSummary(createdAtIso?: string | null, monthlyPrice: number = 59.9) {
  const created = createdAtIso ? new Date(createdAtIso) : new Date()
  const billingStart = new Date(created.getTime() + 7 * 24 * 60 * 60 * 1000)
  const createdParts = getBrazilDateParts(created)
  const startParts = getBrazilDateParts(billingStart)
  const daysInBillingMonth = new Date(Date.UTC(startParts.year, startParts.month, 0)).getUTCDate()
  const billableDays = Math.max(1, daysInBillingMonth - startParts.day + 1)
  const proRataAmount =
    startParts.day === 1
      ? Number(monthlyPrice.toFixed(2))
      : Number(((monthlyPrice * billableDays) / daysInBillingMonth).toFixed(2))

  return {
    createdDateStr: createdParts.isoDate,
    createdYearMonth: `${createdParts.year}-${String(createdParts.month).padStart(2, '0')}`,
    billingStartDateStr: startParts.isoDate,
    billingStartYearMonth: `${startParts.year}-${String(startParts.month).padStart(2, '0')}`,
    daysInBillingMonth,
    billableDays,
    proRataAmount,
  }
}
