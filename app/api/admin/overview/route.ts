import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../lib/supabaseAdmin'

export const dynamic = 'force-dynamic'
export const revalidate = 0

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
      admin.auth.admin.listUsers({ perPage: 1000 }),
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

    const defaultPlan =
      allPlans.find((p: any) => p.is_active) ||
      allPlans[0] || { name: 'Starter', price_monthly: 97 }

    const defaultPrice = Number(defaultPlan.price_monthly || 97)

    let activeSubscriptions = 0
    let mrr = 0
    let pastDueCount = 0

    // Baseia-se nas lojas existentes (e se houver assinaturas explícitas, usa o valor/status delas)
    if (allStores.length > 0) {
      for (const st of allStores) {
        const sub = allSubs.find((sb: any) => sb.store_id === st.id)
        const status = sub?.status || 'active'

        if (status === 'active') {
          activeSubscriptions++
          const matchedPlan = allPlans.find((p: any) => p.id === sub?.plan_id || p.name === sub?.plan_name)
          const amount =
            Number(sub?.amount || 0) > 0
              ? Number(sub.amount)
              : Number(matchedPlan?.price_monthly || defaultPrice)
          mrr += amount
        } else if (status === 'past_due' || status === 'trialing') {
          pastDueCount++
        }
      }
    } else if (users.length > 0) {
      // Fallback caso allStores venha vazio por qualquer razão
      activeSubscriptions = users.length
      mrr = users.length * defaultPrice
    }

    const todayStr = new Date().toISOString().split('T')[0]
    const overdueInvoicesCount = allPayments.filter(
      (tx: any) => tx.status === 'open' && tx.due_date && tx.due_date < todayStr
    ).length
    pastDueCount = Math.max(pastDueCount, overdueInvoicesCount)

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
        subscription: sub || { plan_name: defaultPlan.name, amount: defaultPrice, status: 'active' },
      }
    })

    return NextResponse.json(
      {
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
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    )
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
