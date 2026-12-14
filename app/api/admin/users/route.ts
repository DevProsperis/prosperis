import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../lib/supabaseAdmin'
import { buildYearScheduleForUser, getBrazilDateParts } from '../../../../lib/billing'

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
      { data: profiles },
      { data: products },
      { data: simulations },
    ] = await Promise.all([
      admin.auth.admin.listUsers({ perPage: 1000 }),
      admin.from('stores').select('*').order('created_at', { ascending: false }),
      admin.from('subscriptions').select('*'),
      admin.from('profiles').select('*'),
      admin.from('products').select('id, store_id'),
      admin.from('inventory_simulations').select('id, store_id'),
    ])

    const users = (authUsersData?.users || []).map((u: any) => {
      const profile = (profiles || []).find((p: any) => p.id === u.id)
      const store =
        (profile?.store_id ? (stores || []).find((s: any) => s.id === profile.store_id) : null) ||
        (stores || []).find((s: any) => s.user_id === u.id) ||
        null
      const sub = store ? (subscriptions || []).find((sb: any) => sb.store_id === store.id) : null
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
        store,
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
    const userCreatedAt = createdUser.user.created_at
    let storeId = null

    if (store_name) {
      const cleanCnpj = (cnpj || '').trim() || `ISENTO-${userId.slice(0, 8)}`
      const { data: newStore, error: storeErr } = await admin
        .from('stores')
        .insert([{
          user_id: userId,
          name: store_name,
          cnpj: cleanCnpj,
          city: city || '',
          phone_whatsapp: phone_whatsapp || '',
          due_day: 1,
        }])
        .select()
        .single()

      if (storeErr) {
        return NextResponse.json({
          error: storeErr.message.includes('stores_cnpj_key')
            ? 'Usuário criado, mas este CNPJ já está em uso por outra loja.'
            : storeErr.message,
        }, { status: 400 })
      }

      if (newStore) storeId = newStore.id
    }

    await admin.from('profiles').upsert([{
      id: userId,
      store_id: storeId,
      full_name: full_name || email.split('@')[0],
      email,
      role: 'admin',
      status: 'active',
    }])

    if (storeId) {
      let selectedPlan: any = null
      if (plan_id) {
        const { data: p } = await admin.from('plans').select('*').eq('id', plan_id).maybeSingle()
        selectedPlan = p
      } else {
        const { data: defaultPlan } = await admin.from('plans').select('*').order('price_monthly', { ascending: true }).limit(1).maybeSingle()
        selectedPlan = defaultPlan
      }

      const planName = selectedPlan?.name || 'Starter'
      const monthlyPrice = Number(selectedPlan?.price_monthly || 97)

      const { data: createdSub } = await admin
        .from('subscriptions')
        .insert([{
          store_id: storeId,
          plan_id: selectedPlan?.id || null,
          plan_name: planName,
          amount: monthlyPrice,
          status: 'active',
          payment_method: 'Pix',
        }])
        .select()
        .single()

      // Gera automaticamente as parcelas a partir do mês de criação (com 7 dias grátis + 1ª proporcional)
      const createdParts = getBrazilDateParts(userCreatedAt)
      const schedule = buildYearScheduleForUser({
        createdAtIso: userCreatedAt,
        targetYear: createdParts.year,
        monthlyPrice,
        dueDay: 1,
      })

      if (schedule.items.length > 0) {
        await admin.from('payment_transactions').insert(
          schedule.items.map((item) => ({
            store_id: storeId,
            subscription_id: createdSub?.id || null,
            reference_month: item.reference_month,
            due_date: item.due_date,
            plan_name: planName,
            amount: item.amount,
            status: item.status,
            payment_method: 'Pix',
            paid_at: null,
            notes: item.notes,
          }))
        )
      }
    }

    return NextResponse.json({ success: true, userId })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
