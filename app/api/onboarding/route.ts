import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin'
import { buildYearScheduleForUser, getBrazilDateParts } from '../../../lib/billing'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace('Bearer ', '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const body = await req.json()
    const {
      full_name,
      cpf,
      phone,
      store_name,
      cnpj,
      phone_whatsapp,
      zip_code,
      street,
      street_number,
      neighborhood,
      city,
      state_uf,
    } = body

    if (!store_name || !cnpj || !city) {
      return NextResponse.json({ error: 'Nome da loja, CNPJ e cidade são obrigatórios.' }, { status: 400 })
    }

    // Verifica se já possui loja
    const { data: existingStore } = await admin
      .from('stores')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (existingStore) {
      return NextResponse.json({ store: existingStore })
    }

    const { data: newStore, error: storeErr } = await admin
      .from('stores')
      .insert([
        {
          user_id: user.id,
          name: store_name.trim(),
          cnpj: cnpj.trim(),
          phone_whatsapp: (phone_whatsapp || phone || '').trim(),
          zip_code: (zip_code || '').trim(),
          street: (street || '').trim(),
          street_number: (street_number || '').trim(),
          neighborhood: (neighborhood || '').trim(),
          city: city.trim(),
          state_uf: (state_uf || '').trim().toUpperCase(),
          due_day: 10,
        },
      ])
      .select()
      .single()

    if (storeErr || !newStore) {
      const msg = storeErr?.message?.includes('stores_cnpj_key')
        ? 'Este CNPJ já está cadastrado no sistema.'
        : storeErr?.message || 'Erro ao cadastrar estabelecimento.'
      return NextResponse.json({ error: msg }, { status: 400 })
    }

    const resolvedName =
      (full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Lojista').trim()

    await admin.from('profiles').upsert([
      {
        id: user.id,
        store_id: newStore.id,
        full_name: resolvedName,
        email: user.email,
        cpf: (cpf || '').trim(),
        phone: (phone || phone_whatsapp || '').trim(),
        role: 'admin',
        status: 'active',
        last_seen_at: new Date().toISOString(),
      },
    ])

    // Vincular plano inicial padrão (Starter ou menor plano ativo)
    const { data: defaultPlan } = await admin
      .from('plans')
      .select('*')
      .eq('is_active', true)
      .order('price_monthly', { ascending: true })
      .limit(1)
      .maybeSingle()

    const planName = defaultPlan?.name || 'Starter'
    const monthlyPrice = Number(defaultPlan?.price_monthly || 97)

    const { data: createdSub } = await admin
      .from('subscriptions')
      .insert([
        {
          store_id: newStore.id,
          plan_id: defaultPlan?.id || null,
          plan_name: planName,
          amount: monthlyPrice,
          status: 'active',
          payment_method: 'Pix',
        },
      ])
      .select()
      .single()

    // Gerar carnê anual a partir do mês de cadastro (7 dias grátis + 1ª mensalidade proporcional)
    const createdParts = getBrazilDateParts(user.created_at)
    const schedule = buildYearScheduleForUser({
      createdAtIso: user.created_at,
      targetYear: createdParts.year,
      monthlyPrice,
      dueDay: 10,
    })

    if (schedule.items.length > 0) {
      await admin.from('payment_transactions').insert(
        schedule.items.map((item) => ({
          store_id: newStore.id,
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

    await admin.from('usage_logs').insert([
      {
        store_id: newStore.id,
        user_id: user.id,
        action_type: 'account_created',
        details: `Auto-cadastro concluído para ${newStore.name} (Plano ${planName})`,
      },
    ])

    return NextResponse.json({ store: newStore })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
