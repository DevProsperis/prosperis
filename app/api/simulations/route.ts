import { checkStoreBillingBlock } from '../../../lib/billingGuard'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin'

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
    const { admin, store } = ctx

    const body = await req.json()
    const title = (body.title || '').trim()
    if (!title) {
      return NextResponse.json({ error: 'Informe um nome para a simulação.' }, { status: 400 })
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

    return NextResponse.json({ simulation })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
