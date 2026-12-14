import { getSupabaseAdmin } from './supabaseAdmin'

export async function checkStoreBillingBlock(storeId: string) {
  const admin = getSupabaseAdmin()
  const brNow = new Date(Date.now() - 3 * 60 * 60 * 1000)
  const todayStr = brNow.toISOString().split('T')[0]

  const [{ data: store }, { data: sub }, { data: openInvoices }] = await Promise.all([
    admin.from('stores').select('user_id, trial_ends_at').eq('id', storeId).maybeSingle(),
    admin.from('subscriptions').select('status, plan_name').eq('store_id', storeId).maybeSingle(),
    admin
      .from('payment_transactions')
      .select('*')
      .eq('store_id', storeId)
      .eq('status', 'open')
      .order('due_date', { ascending: true }),
  ])

  if (store?.user_id) {
    const { data: profile } = await admin
      .from('profiles')
      .select('status')
      .eq('id', store.user_id)
      .maybeSingle()

    if (profile?.status === 'blocked') {
      return {
        blocked: true,
        reason: 'Conta suspensa pelo administrador do sistema.',
        overdueInvoice: null,
      }
    }
  }

  const inActiveTrial = store?.trial_ends_at ? new Date() < new Date(store.trial_ends_at) : false

  const overdueInvoice = inActiveTrial
    ? null
    : (openInvoices || []).find((inv: any) => {
        if (!inv?.due_date) return false
        const due = String(inv.due_date).split('T')[0]
        return todayStr > due
      })

  if (overdueInvoice) {
    const dueBr = String(overdueInvoice.due_date).split('T')[0].split('-').reverse().join('/')
    return {
      blocked: true,
      reason: `Seu período de teste ou mensalidade referente a ${overdueInvoice.reference_month} venceu em ${dueBr}. Realize o pagamento via Pix para liberar o sistema.`,
      overdueInvoice,
    }
  }

  if (sub?.status === 'suspended' || sub?.status === 'past_due' || sub?.status === 'canceled') {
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
