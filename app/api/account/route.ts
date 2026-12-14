import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin'
import { resolvePlanRules } from '../../../lib/plansConfig'
import { isValidCNPJ, isValidCPF, sanitizeDigits } from '../../../lib/billing'

export const dynamic = 'force-dynamic'

function addDaysStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const { data: profile } = await admin.from('profiles').select('*').eq('id', user.id).maybeSingle()

    const { data: userStores } = await admin
      .from('stores')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    let store = (userStores || []).find((s: any) => s.id === profile?.store_id) || (userStores || [])[0] || null

    if (!store && profile?.store_id) {
      const { data: s } = await admin.from('stores').select('*').eq('id', profile.store_id).maybeSingle()
      store = s
    }

    const defaultRules = resolvePlanRules('Basic')
    if (!store) {
      return NextResponse.json({
        user: { id: user.id, email: user.email, full_name: user.user_metadata?.full_name || '' },
        profile: profile || null,
        store: null,
        subscription: null,
        plan: defaultRules,
        usage: { products: 0, simulations: 0, simulations_month: 0, ai_queries_month: 0 },
        access: { isBlocked: false, reason: '' },
      })
    }

    const now = new Date()
    const brNow = new Date(now.getTime() - 3 * 60 * 60 * 1000)
    const monthStartIso = new Date(Date.UTC(brNow.getUTCFullYear(), brNow.getUTCMonth(), 1, 3, 0, 0)).toISOString()

    const [
      { data: plans },
      { data: invoices },
      { count: totalSimulationsCount },
      { count: activeMonthSimsCount },
      { count: loggedMonthSimsCount },
      { count: monthAiQueriesCount },
    ] = await Promise.all([
      admin.from('plans').select('*'),
      admin
        .from('payment_transactions')
        .select('*')
        .eq('store_id', store.id)
        .order('due_date', { ascending: false }),
      admin.from('inventory_simulations').select('*', { count: 'exact', head: true }).eq('store_id', store.id),
      admin
        .from('inventory_simulations')
        .select('*', { count: 'exact', head: true })
        .eq('store_id', store.id)
        .gte('created_at', monthStartIso),
      admin
        .from('usage_logs')
        .select('*', { count: 'exact', head: true })
        .eq('store_id', store.id)
        .eq('action_type', 'create_simulation')
        .gte('created_at', monthStartIso),
      admin
        .from('assistant_messages')
        .select('*', { count: 'exact', head: true })
        .eq('store_id', store.id)
        .eq('role', 'user')
        .gte('created_at', monthStartIso),
    ])

    // Garante que excluir uma simulação não reduz a cota mensal consumida
    const simulationsMonthUsed = Math.max(activeMonthSimsCount || 0, loggedMonthSimsCount || 0)

        let { data: subscription } = await admin.from('subscriptions').select('*').eq('store_id', store.id).maybeSingle()

    // Efetiva automaticamente downgrade agendado se já chegou a data prevista (virada do mês)
    if (
      subscription?.scheduled_plan_name &&
      subscription?.scheduled_effective_at &&
      new Date() >= new Date(subscription.scheduled_effective_at)
    ) {
      const { data: allPlans } = await admin.from('plans').select('*')
      const targetDb = (allPlans || []).find(
        (p: any) => String(p.name || '').toLowerCase() === String(subscription.scheduled_plan_name).toLowerCase()
      )
      const effRules = resolvePlanRules(subscription.scheduled_plan_name, targetDb)

      const { data: updatedSub } = await admin
        .from('subscriptions')
        .update({
          plan_id: targetDb?.id || subscription.plan_id,
          plan_name: effRules.name,
          amount: effRules.price,
          scheduled_plan_name: null,
          scheduled_effective_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', subscription.id)
        .select('*')
        .single()

      if (updatedSub) subscription = updatedSub
    }

    const matchedDbPlan =
      (plans || []).find((p: any) => p.id === subscription?.plan_id) ||
      (plans || []).find((p: any) => String(p.name || '').toLowerCase() === String(subscription?.plan_name || '').toLowerCase())

    const planRules = resolvePlanRules(subscription?.plan_name || matchedDbPlan?.name || 'Basic', matchedDbPlan)

    const brNowDate = new Date(Date.now() - 3 * 60 * 60 * 1000)
    const todayStr = brNowDate.toISOString().split('T')[0]
    const inActiveTrial = store?.trial_ends_at ? new Date() < new Date(store.trial_ends_at) : false

    const overdueInvoice = inActiveTrial
      ? null
      : (invoices || [])
          .filter((i: any) => i.status === 'open')
          .find((inv: any) => {
            if (!inv.due_date) return false
            return todayStr > inv.due_date
          })

    let isBlocked = false
    let blockReason = ''

    if (user.banned_until || profile?.status === 'blocked') {
      isBlocked = true
      blockReason = 'Conta suspensa pelo administrador do sistema.'
    } else if (subscription?.status === 'canceled') {
      isBlocked = true
      blockReason = 'Assinatura cancelada. Regularize sua situação para reativar o painel.'
    } else if (overdueInvoice) {
      isBlocked = true
      blockReason = `Seu período de teste/mensalidade referente a ${overdueInvoice.reference_month} venceu em ${overdueInvoice.due_date.split('-').reverse().join('/')}. Realize o pagamento proporcional/mensal para liberar o sistema.`
    }

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        full_name: profile?.full_name || user.user_metadata?.full_name || '',
      },
      profile: profile || null,
      store,
      subscription: subscription || null,
      invoices: invoices || [],
      plan: planRules,
      usage: {
        products: 0,
        simulations: totalSimulationsCount || 0,
        simulations_month: simulationsMonthUsed,
        ai_queries_month: monthAiQueriesCount || 0,
      },
      access: {
        isBlocked,
        reason: blockReason,
        overdueInvoice: overdueInvoice || null,
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const body = await req.json()
    const { full_name, cpf, phone, store } = body

    const cleanCpf = sanitizeDigits(cpf || '')
    const cleanCnpj = sanitizeDigits(store?.cnpj || '')
    const cleanPhone = sanitizeDigits(phone || '')

    if (cleanCpf && !isValidCPF(cleanCpf)) {
      return NextResponse.json({ error: 'CPF inválido. Verifique os 11 dígitos.' }, { status: 400 })
    }
    if (store?.id && cleanCnpj && !isValidCNPJ(cleanCnpj)) {
      return NextResponse.json({ error: 'CNPJ inválido. Verifique os 14 dígitos.' }, { status: 400 })
    }
    if (cleanCpf) {
      const { data: dupCpf } = await admin
        .from('profiles')
        .select('id')
        .eq('cpf', cleanCpf)
        .neq('id', user.id)
        .limit(1)
        .maybeSingle()
      if (dupCpf) {
        return NextResponse.json({ error: 'Este CPF já está vinculado a outra conta.' }, { status: 400 })
      }
    }

    await admin.auth.admin.updateUserById(user.id, {
      user_metadata: { full_name },
    })

    if (store?.id) {
      const { error: stErr } = await admin
        .from('stores')
        .update({
          name: store.name,
          cnpj: cleanCnpj || store.cnpj,
          phone_whatsapp: sanitizeDigits(store.phone_whatsapp || ''),
          zip_code: store.zip_code || '',
          street: store.street || '',
          street_number: store.street_number || '',
          neighborhood: store.neighborhood || '',
          city: store.city || '',
          state_uf: (store.state_uf || '').toUpperCase(),
        })
        .eq('id', store.id)
        .eq('user_id', user.id)

      if (stErr) {
        const msg = stErr.message.includes('stores_cnpj_key')
          ? 'Este CNPJ já está vinculado a outra conta.'
          : stErr.message
        return NextResponse.json({ error: msg }, { status: 400 })
      }
    }

    await admin.from('profiles').upsert([
      {
        id: user.id,
        store_id: store?.id || null,
        full_name,
        email: user.email,
        cpf: cleanCpf || '',
        phone: cleanPhone || '',
        last_seen_at: new Date().toISOString(),
      },
    ])

    if (store?.id) {
      await admin.from('usage_logs').insert([
        {
          store_id: store.id,
          user_id: user.id,
          action_type: 'profile_updated',
          details: 'Dados cadastrais e da loja atualizados pelo próprio usuário',
        },
      ])
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
