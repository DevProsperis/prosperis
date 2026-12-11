export interface PlanRules {
  name: string
  price: number
  max_products: number
  max_simulations: number
  max_ai_queries: number
  isUnlimitedProducts: boolean
  isUnlimitedSimulations: boolean
  isUnlimitedAi: boolean
}

export function resolvePlanRules(planName?: string | null, dbPlan?: any): PlanRules {
  const normalized = String(planName || dbPlan?.name || 'Basic').trim().toLowerCase()

  if (normalized.includes('avan') || normalized.includes('enterprise') || normalized.includes('estrat')) {
    return {
      name: 'Avançado',
      price: Number(dbPlan?.price_monthly ?? 69.9),
      max_products: 999999,
      max_simulations: 999999,
      max_ai_queries: 999999,
      isUnlimitedProducts: true,
      isUnlimitedSimulations: true,
      isUnlimitedAi: true,
    }
  }

  if (normalized.includes('pro')) {
    return {
      name: 'Pro',
      price: Number(dbPlan?.price_monthly ?? 59.9),
      max_products: Number(dbPlan?.max_products ?? 500),
      max_simulations: Number(dbPlan?.max_simulations ?? 20),
      max_ai_queries: Number(dbPlan?.max_ai_queries ?? 90),
      isUnlimitedProducts: false,
      isUnlimitedSimulations: false,
      isUnlimitedAi: false,
    }
  }

  // Se for um plano legado ('starter' / 'essencial'), aplica os limites oficiais do Basic
  const isLegacyName = normalized.includes('starter') || normalized.includes('essencial')

  return {
    name: 'Basic',
    price: Number(!isLegacyName && dbPlan?.price_monthly ? dbPlan.price_monthly : 49.9),
    max_products: Number(!isLegacyName && dbPlan?.max_products ? dbPlan.max_products : 150),
    max_simulations: Number(!isLegacyName && dbPlan?.max_simulations ? dbPlan.max_simulations : 4),
    max_ai_queries: Number(!isLegacyName && dbPlan?.max_ai_queries ? dbPlan.max_ai_queries : 30),
    isUnlimitedProducts: false,
    isUnlimitedSimulations: false,
    isUnlimitedAi: false,
  }
}
