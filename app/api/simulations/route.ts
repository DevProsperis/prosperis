import { checkStoreBillingBlock } from '../../../lib/billingGuard'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin'
import { resolvePlanRules } from '../../../lib/plansConfig'

export const dynamic = 'force-dynamic'

async function resolveUserStore(req: Request) {
  const authHeader = req.headers.get('authorization') || ''
  const token = authHeader.replace('Bearer ', '').trim()
  if (!token) return { error: 'Sessão expirada. Faça login novamente.', status: 401 }

  const admin = getSupabaseAdmin()
  const { data: { user }, error: userErr } = await admin.auth.getUser(token)
  if (userErr || !user) return { error: 'Sessão inválida. Faça login novamente.', status: 401 }

  const { data: profile } = await admin.from('profiles').select('store_id').eq('id', user.id).maybeSingle()
  let store = null

  if (profile?.store_id) {
    const { data: st } = await admin.from('stores').select('*').eq('id', profile.store_id).maybeSingle()
    store = st
  }

  if (!store) {
    const { data: st } = await admin
      .from('stores')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    store = st
  }

  if (!store) {
    return { error: 'Nenhuma loja vinculada a este usuário.', status: 400 }
  }

  const bCheck = await checkStoreBillingBlock(store.id)
  if (bCheck.blocked) {
    return { error: bCheck.reason || 'Acesso suspenso por pendência financeira.', status: 403 }
  }

  return { admin, user, store }
}

export async function GET(req: Request) {
  try {
    const ctx = await resolveUserStore(req)
    if ('error' in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    const { admin, store } = ctx

    const { data: simulations, error } = await admin
      .from('inventory_simulations')
      .select('*')
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    return NextResponse.json({ store, simulations: simulations || [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await resolveUserStore(req)
    if ('error' in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    const { admin, user, store } = ctx

    const body = await req.json()
    const title = (body.title || '').trim()
    if (!title) {
      return NextResponse.json({ error: 'Informe um nome para a simulação.' }, { status: 400 })
    }

    // Valida cota mensal do plano antes de criar simulação
    const brNow = new Date(Date.now() - 3 * 60 * 60 * 1000)
    const monthStartIso = new Date(Date.UTC(brNow.getUTCFullYear(), brNow.getUTCMonth(), 1, 3, 0, 0)).toISOString()
    const [{ data: subscription }, { count: activeMonthSims }, { count: loggedMonthSims }] = await Promise.all([
      admin.from('subscriptions').select('plan_name').eq('store_id', store.id).maybeSingle(),
      admin.from('inventory_simulations').select('*', { count: 'exact', head: true }).eq('store_id', store.id).gte('created_at', monthStartIso),
      admin.from('usage_logs').select('*', { count: 'exact', head: true }).eq('store_id', store.id).eq('action_type', 'create_simulation').gte('created_at', monthStartIso),
    ])
    const planRules = resolvePlanRules(subscription?.plan_name || 'Basic')
    const monthUsed = Math.max(activeMonthSims || 0, loggedMonthSims || 0)
    if (!planRules.isUnlimitedSimulations && monthUsed >= planRules.max_simulations) {
      return NextResponse.json(
        { error: `Limite mensal de ${planRules.max_simulations} simulações do plano ${planRules.name} atingido.` },
        { status: 403 }
      )
    }

    const { data: simulation, error } = await admin
      .from('inventory_simulations')
      .insert([
        {
          store_id: store.id,
          title,
          period_days: Number(body.period_days || 15),
        },
      ])
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    await admin.from('usage_logs').insert([{
      store_id: store.id,
      user_id: user.id,
      action_type: 'create_simulation',
      details: `Simulação "${title}" criada.`,
    }])

    return NextResponse.json({ simulation })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
