import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../lib/supabaseAdmin'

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
      { count: productsCount },
      { count: salesCount },
      { count: simulationsCount },
    ] = await Promise.all([
      admin.auth.admin.listUsers(),
      admin.from('stores').select('*').order('created_at', { ascending: false }),
      admin.from('subscriptions').select('*'),
      admin.from('payment_transactions').select('*').order('created_at', { ascending: false }).limit(10),
      admin.from('products').select('*', { count: 'exact', head: true }),
      admin.from('sales_history').select('*', { count: 'exact', head: true }),
      admin.from('inventory_simulations').select('*', { count: 'exact', head: true }),
    ])

    const users = authUsersData?.users || []
    const activeSubs = (subscriptions || []).filter((s: any) => s.status === 'active')
    const overdueSubs = (subscriptions || []).filter((s: any) => s.status === 'overdue' || s.status === 'pending')
    const mrr = activeSubs.reduce((acc: number, s: any) => acc + Number(s.amount || 0), 0)

    const enrichedUsers = users.map((u: any) => {
      const userStore = (stores || []).find((st: any) => st.user_id === u.id)
      const sub = userStore ? (subscriptions || []).find((sb: any) => sb.store_id === userStore.id) : null
      return {
        id: u.id,
        email: u.email,
        full_name: u.user_metadata?.full_name || u.email?.split('@')[0] || 'Usuário',
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
        banned_until: u.banned_until,
        store: userStore || null,
        subscription: sub || null,
      }
    })

    return NextResponse.json({
      kpis: {
        totalUsers: users.length,
        totalStores: (stores || []).length,
        mrr,
        activeSubscriptions: activeSubs.length,
        overdueSubscriptions: overdueSubs.length,
        productsCount: productsCount || 0,
        salesCount: salesCount || 0,
        simulationsCount: simulationsCount || 0,
      },
      users: enrichedUsers,
      recentPayments: payments || [],
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
