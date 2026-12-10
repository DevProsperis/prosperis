import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../lib/supabaseAdmin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const ctx = await verifyAdminRequest(req)
    if (!ctx) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 })
    const { admin } = ctx

    const [
      { data: authUsersData },
      { data: stores },
      { data: subscriptions },
      { data: payments },
      { data: plans },
      { count: productsCount },
      { count: salesCount },
      { count: simulationsCount },
      { data: profiles },
    ] = await Promise.all([
      admin.auth.admin.listUsers(),
      admin.from('stores').select('*').order('created_at', { ascending: false }),
      admin.from('subscriptions').select('*'),
      admin.from('payment_transactions').select('*').order('created_at', { ascending: false }).limit(20),
      admin.from('plans').select('*'),
      admin.from('products').select('*', { count: 'exact', head: true }),
      admin.from('sales_history').select('*', { count: 'exact', head: true }),
      admin.from('inventory_simulations').select('*', { count: 'exact', head: true }),
      admin.from('profiles').select('*'),
    ])

    const users = authUsersData?.users || []
    const allStores = stores || []
    const allSubs = subscriptions || []
    const allPayments = payments || []
    const allPlans = plans || []
    const allProfiles = profiles || []

    // Calcula MRR real considerando assinatura ativa ou valor do plano vinculado
    let activeSubscriptions = 0
    let mrr = 0
    let pastDueCount = 0

    for (const s of allSubs) {
      if (s.status === 'active') {
        activeSubscriptions++
        const matchedPlan = allPlans.find((p: any) => p.id === s.plan_id || p.name === s.plan_name)
        const val = Number(s.amount || 0) > 0 ? Number(s.amount) : Number(matchedPlan?.price_monthly || 0)
        mrr += val
      } else if (s.status === 'past_due' || s.status === 'trialing') {
        pastDueCount++
      }
    }

    const enrichedUsers = users.map((u: any) => {
      const profile = allProfiles.find((p: any) => p.id === u.id)
      const store =
        (profile?.store_id ? allStores.find((st: any) => st.id === profile.store_id) : null) ||
        allStores.find((st: any) => st.user_id === u.id) ||
        null
      const sub = store ? allSubs.find((sb: any) => sb.store_id === store.id) : null
      return {
        id: u.id,
        email: u.email,
        full_name: profile?.full_name || u.user_metadata?.full_name || u.email?.split('@')[0] || 'Usuário',
        role: profile?.role || 'admin',
        status: u.banned_until ? 'blocked' : (profile?.status || 'active'),
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
        store,
        subscription: sub || null,
      }
    })

    return NextResponse.json({
      kpis: {
        totalUsers: users.length,
        totalStores: allStores.length,
        activeSubscriptions,
        mrr,
        pastDueCount,
        totalProducts: productsCount || 0,
        totalSales: salesCount || 0,
        totalSimulations: simulationsCount || 0,
      },
      recentUsers: enrichedUsers.slice(0, 8),
      recentPayments: allPayments.slice(0, 8),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
