import { getSupabaseAdmin } from './supabaseAdmin'

function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('T')[0].split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

export async function checkStoreBillingBlock(storeId: string) {
  const admin = getSupabaseAdmin()
  const todayStr = new Date().toISOString().split('T')[0]

  const [{ data: sub }, { data: openInvoices }] = await Promise.all([
    admin.from('subscriptions').select('status, plan_name').eq('store_id', storeId).maybeSingle(),
    admin
      .from('payment_transactions')
      .select('*')
      .eq('store_id', storeId)
      .eq('status', 'open')
      .order('due_date', { ascending: true }),
  ])

  const overdueInvoice = (openInvoices || []).find((inv: any) => {
    if (!inv?.due_date) return false
    const graceLimit = addDaysToDateStr(String(inv.due_date), 5) // dia 10 + 5 dias = dia 15
    return todayStr > graceLimit
  })

  if (overdueInvoice) {
    const graceLimit = addDaysToDateStr(String(overdueInvoice.due_date), 5)
    const [yy, mm, dd] = graceLimit.split('-')
    return {
      blocked: true,
      reason: `A mensalidade de referência ${overdueInvoice.reference_month} ultrapassou o prazo limite de pagamento (${dd}/${mm}/${yy}). As utilidades do sistema estão bloqueadas até a compensação do Pix.`,
      overdueInvoice,
    }
  }

  if (sub?.status === 'suspended' || sub?.status === 'past_due') {
    return {
      blocked: true,
      reason: 'Sua assinatura está suspensa por pendência financeira. Regularize via Pix para liberar as funcionalidades.',
      overdueInvoice: (openInvoices || [])[0] || null,
    }
  }

  return {
    blocked: false,
    reason: '',
    overdueInvoice: null,
  }
}
