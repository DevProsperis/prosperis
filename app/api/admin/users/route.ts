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
      { data: profiles },
      { data: products },
      { data: simulations },
    ] = await Promise.all([
      admin.auth.admin.listUsers(),
      admin.from('stores').select('*'),
      admin.from('subscriptions').select('*'),
      admin.from('profiles').select('*'),
      admin.from('products').select('id, store_id'),
      admin.from('inventory_simulations').select('id, store_id'),
    ])

    const users = (authUsersData?.users || []).map((u: any) => {
      const store = (stores || []).find((s: any) => s.user_id === u.id)
      const sub = store ? (subscriptions || []).find((sb: any) => sb.store_id === store.id) : null
      const profile = (profiles || []).find((p: any) => p.id === u.id)
      const prodCount = store ? (products || []).filter((p: any) => p.store_id === store.id).length : 0
      const simCount = store ? (simulations || []).filter((s: any) => s.store_id === store.id).length : 0

      return {
        id: u.id,
        email: u.email,
        full_name: profile?.full_name || u.user_metadata?.full_name || u.email?.split('@')[0] || 'Usuário',
        role: profile?.role || 'admin',
        status: u.banned_until ? 'blocked' : (profile?.status || 'active'),
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
        store: store || null,
        subscription: sub || null,
        usage: { products: prodCount, simulations: simCount },
      }
    })

    return NextResponse.json({ users })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await verifyAdminRequest(req)
    if (!ctx) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 })
    const { admin } = ctx

    const body = await req.json()
    const { email, password, full_name, store_name, cnpj, city, phone_whatsapp, plan_id } = body

    if (!email || !password) {
      return NextResponse.json({ error: 'E-mail e senha são obrigatórios.' }, { status: 400 })
    }

    // 1. Criar usuário no Supabase Auth
    const { data: createdUser, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name },
    })

    if (authErr || !createdUser.user) {
      return NextResponse.json({ error: authErr?.message || 'Erro ao criar usuário' }, { status: 400 })
    }

    const userId = createdUser.user.id
    let storeId = null

    // 2. Criar Loja se informada
    if (store_name) {
      const { data: newStore, error: storeErr } = await admin
        .from('stores')
        .insert([{
          user_id: userId,
          name: store_name,
          cnpj: cnpj || `00.000.000/0001-${Math.floor(10 + Math.random() * 89)}`,
          city: city || 'Não informada',
          phone_whatsapp: phone_whatsapp || '',
        }])
        .select()
        .single()

      if (!storeErr && newStore) {
        storeId = newStore.id
      }
    }

    // 3. Criar Profile
    await admin.from('profiles').upsert([{
      id: userId,
      store_id: storeId,
      full_name: full_name || email.split('@')[0],
      email,
      role: 'admin',
      status: 'active',
    }])

    // 4. Vincular Plano / Assinatura se houver loja
    if (storeId) {
      let selectedPlan: any = null
      if (plan_id) {
        const { data: p } = await admin.from('plans').select('*').eq('id', plan_id).maybeSingle()
        selectedPlan = p
      }

      await admin.from('subscriptions').insert([{
        store_id: storeId,
        plan_id: selectedPlan?.id || null,
        plan_name: selectedPlan?.name || 'Starter',
        amount: selectedPlan?.price_monthly || 0,
        status: 'active',
        payment_method: 'Pix',
      }])
    }

    return NextResponse.json({ success: true, userId })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
