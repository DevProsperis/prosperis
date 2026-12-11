import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabaseAdmin'
import { resolvePlanRules } from '../../../../lib/plansConfig'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const body = await req.json()
    const targetPlanName = String(body?.planName || '').trim()
    if (!targetPlanName) {
      return NextResponse.json({ error: 'Selecione um plano válido.' }, { status: 400 })
    }

    const { data: profile } = await admin.from('profiles').select('store_id').eq('id', user.id).maybeSingle()
    const { data: userStores } = await admin
      .from('stores')
      .select('id, name, due_day')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    const store = (userStores || []).find((s: any) => s.id === profile?.store_id) || (userStores || [])[0] || null
    if (!store) {
      return NextResponse.json({ error: 'Loja não encontrada para este usuário.' }, { status: 404 })
    }

    const { data: dbPlans } = await admin.from('plans').select('*').eq('is_active', true)
    const matchedDbPlan = (dbPlans || []).find(
      (p: any) => String(p.name || '').trim().toLowerCase() === targetPlanName.toLowerCase()
    )

    const rules = resolvePlanRules(targetPlanName, matchedDbPlan)

    const { data: currentSub } = await admin
      .from('subscriptions')
      .select('*')
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    const nowIso = new Date().toISOString()

    // Atualiza a assinatura existente sem conceder novos 7 dias gratuitos (mantém ciclo e datas originais)
    if (currentSub?.id) {
      const { error: updateErr } = await admin
        .from('subscriptions')
        .update({
          plan_id: matchedDbPlan?.id || currentSub.plan_id || null,
          plan_name: rules.name,
          amount: rules.price,
          status: currentSub.status === 'canceled' ? 'active' : (currentSub.status || 'active'),
          payment_method: currentSub.payment_method || 'Pix',
          updated_at: nowIso,
        })
        .eq('id', currentSub.id)

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 400 })
      }
    } else {
      const { error: insertErr } = await admin.from('subscriptions').insert([
        {
          store_id: store.id,
          plan_id: matchedDbPlan?.id || null,
          plan_name: rules.name,
          amount: rules.price,
          status: 'active',
          payment_method: 'Pix',
          current_period_start: nowIso,
          updated_at: nowIso,
        },
      ])

      if (insertErr) {
        return NextResponse.json({ error: insertErr.message }, { status: 400 })
      }
    }

    // Atualiza parcelas futuras em aberto para refletir o novo plano e valor (sem carência de 7 dias)
    const todayStr = nowIso.split('T')[0]
    const { data: openFutureInvoices } = await admin
      .from('payment_transactions')
      .select('id')
      .eq('store_id', store.id)
      .eq('status', 'open')
      .gte('due_date', todayStr)

    if ((openFutureInvoices || []).length > 0) {
      await admin
        .from('payment_transactions')
        .update({
          plan_name: rules.name,
          amount: rules.price,
          mp_payment_id: null,
          mp_qr_code: null,
          mp_qr_code_base64: null,
          mp_ticket_url: null,
        })
        .eq('store_id', store.id)
        .eq('status', 'open')
        .gte('due_date', todayStr)
    } else {
      // Caso não exista parcela futura em aberto (ex.: cliente já passou do 1º mês), cria a cobrança do ciclo sem 7 dias grátis
      const brNow = new Date(Date.now() - 3 * 60 * 60 * 1000)
      const refMonth = `${brNow.getUTCFullYear()}-${String(brNow.getUTCMonth() + 1).padStart(2, '0')}`
      const dueDay = Number(store.due_day || brNow.getUTCDate())
      const dueDateObj = new Date(Date.UTC(brNow.getUTCFullYear(), brNow.getUTCMonth(), Math.min(28, dueDay)))
      if (dueDateObj.toISOString().split('T')[0] < todayStr) {
        dueDateObj.setUTCMonth(dueDateObj.getUTCMonth() + 1)
      }

      await admin.from('payment_transactions').insert([
        {
          store_id: store.id,
          plan_name: rules.name,
          reference_month: refMonth,
          amount: rules.price,
          status: 'open',
          payment_method: 'Pix',
          due_date: dueDateObj.toISOString().split('T')[0],
        },
      ])
    }

    await admin.from('usage_logs').insert([
      {
        store_id: store.id,
        user_id: user.id,
        action_type: 'plan_upgraded',
        details: `Plano alterado pelo lojista para ${rules.name} (R$ ${rules.price.toFixed(2)}/mês) sem novo período trial`,
      },
    ])

    return NextResponse.json({
      success: true,
      plan: rules,
      message: `Plano atualizado para ${rules.name}! Seus novos limites já estão liberados.`,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
