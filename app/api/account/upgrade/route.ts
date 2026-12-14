import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabaseAdmin'
import { resolvePlanRules } from '../../../../lib/plansConfig'
import { checkStoreBillingBlock } from '../../../../lib/billingGuard'

export const dynamic = 'force-dynamic'

function getBrazilDateParts(date = new Date()) {
  const br = new Date(date.getTime() - 3 * 60 * 60 * 1000)
  const year = br.getUTCFullYear()
  const month = br.getUTCMonth() + 1 // 1..12
  const day = br.getUTCDate()
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const refMonth = `${year}-${String(month).padStart(2, '0')}`

  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  const nextRefMonth = `${nextYear}-${String(nextMonth).padStart(2, '0')}`
  const nextMonthStartIso = new Date(Date.UTC(nextYear, nextMonth - 1, 1, 3, 0, 0)).toISOString()

  return { year, month, day, daysInMonth, refMonth, nextRefMonth, nextMonthStartIso }
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const body = await req.json()
    const action = String(body?.action || 'change_plan')
    const targetPlanName = String(body?.planName || '').trim()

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

    const billingCheck = await checkStoreBillingBlock(store.id)
    if (billingCheck.blocked) {
      return NextResponse.json({ error: billingCheck.reason }, { status: 403 })
    }

    const { data: currentSub } = await admin
      .from('subscriptions')
      .select('*')
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    // Permite cancelar um downgrade agendado antes da virada do mês
    if (action === 'cancel_scheduled') {
      if (currentSub?.id) {
        await admin
          .from('subscriptions')
          .update({
            scheduled_plan_name: null,
            scheduled_effective_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', currentSub.id)
      }
      return NextResponse.json({
        success: true,
        message: 'Agendamento de redução de plano cancelado. Seu plano atual permanece ativo.',
      })
    }

    if (!targetPlanName) {
      return NextResponse.json({ error: 'Selecione um plano válido.' }, { status: 400 })
    }

    const { data: dbPlans } = await admin.from('plans').select('*').eq('is_active', true)
    const matchedDbPlan = (dbPlans || []).find(
      (p: any) => String(p.name || '').trim().toLowerCase() === targetPlanName.toLowerCase()
    )

    const newRules = resolvePlanRules(targetPlanName, matchedDbPlan)
    const currentRules = resolvePlanRules(currentSub?.plan_name || 'Basic')
    const nowIso = new Date().toISOString()
    const br = getBrazilDateParts()

    if (newRules.name.toLowerCase() === currentRules.name.toLowerCase()) {
      return NextResponse.json({ error: 'Você já está neste plano.' }, { status: 400 })
    }

    const isUpgrade = newRules.price > currentRules.price

    // =========================================================================
    // CASO 1: DOWNGRADE (DIMINUIR PLANO) -> ENTRA EM VIGOR NO DIA 1º DO MÊS SEGUINTE
    // =========================================================================
    if (!isUpgrade) {
      if (currentSub?.id) {
        const { error: schedErr } = await admin
          .from('subscriptions')
          .update({
            scheduled_plan_name: newRules.name,
            scheduled_effective_at: br.nextMonthStartIso,
            updated_at: nowIso,
          })
          .eq('id', currentSub.id)

        if (schedErr) {
          // Fallback caso as colunas scheduled_* ainda não existam no banco
          return NextResponse.json(
            {
              error:
                'Execute o SQL de colunas de agendamento no Supabase antes de agendar downgrade: ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS scheduled_plan_name TEXT, ADD COLUMN IF NOT EXISTS scheduled_effective_at TIMESTAMPTZ;',
            },
            { status: 400 }
          )
        }
      }

      await admin.from('usage_logs').insert([
        {
          store_id: store.id,
          user_id: user.id,
          action_type: 'plan_downgrade_scheduled',
          details: `Redução para ${newRules.name} agendada para 01/${br.nextRefMonth.split('-')[1]}/${br.nextRefMonth.split('-')[0]}. Mês atual permanece no plano ${currentRules.name}.`,
        },
      ])

      return NextResponse.json({
        success: true,
        mode: 'scheduled_downgrade',
        plan: currentRules,
        scheduledPlan: newRules.name,
        effectiveDate: `01/${br.nextRefMonth.split('-')[1]}/${br.nextRefMonth.split('-')[0]}`,
        message: `Redução agendada! Você continua usando o plano ${currentRules.name} até o fim deste mês (com cobrança cheia referente ao uso atual) e o plano ${newRules.name} entra em vigor automaticamente em 01/${br.nextRefMonth.split('-')[1]}/${br.nextRefMonth.split('-')[0]}.`,
      })
    }

    // =========================================================================
    // CASO 2: UPGRADE (AUMENTAR PLANO) -> LIBERA NA HORA + CÁLCULO PROPORCIONAL (PRO-RATA)
    // =========================================================================
    const daysInOldPlan = Math.max(1, br.day - 1)
    const daysInNewPlan = Math.max(1, br.daysInMonth - daysInOldPlan)
    const rawProRata =
      (currentRules.price / br.daysInMonth) * daysInOldPlan +
      (newRules.price / br.daysInMonth) * daysInNewPlan
    const proRataAmount = Number(rawProRata.toFixed(2))

    if (currentSub?.id) {
      const { error: updateErr } = await admin
        .from('subscriptions')
        .update({
          plan_id: matchedDbPlan?.id || currentSub.plan_id || null,
          plan_name: newRules.name,
          amount: newRules.price,
          scheduled_plan_name: null,
          scheduled_effective_at: null,
          status: currentSub.status || 'active',
          payment_method: currentSub.payment_method || 'Pix',
          updated_at: nowIso,
        })
        .eq('id', currentSub.id)

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 400 })
      }
    } else {
      await admin.from('subscriptions').insert([
        {
          store_id: store.id,
          plan_id: matchedDbPlan?.id || null,
          plan_name: newRules.name,
          amount: newRules.price,
          status: 'active',
          payment_method: 'Pix',
          current_period_start: nowIso,
          updated_at: nowIso,
        },
      ])
    }

    // Modelo pós-pago (referente ao mês utilizado):
    // A fatura referente ao mês atual (vencimento no mês seguinte) recebe o valor proporcional.
    // Se houver uma fatura em aberto referente ao mês ANTERIOR já fechado, ela NÃO é alterada!
    const { data: openInvoices } = await admin
      .from('payment_transactions')
      .select('*')
      .eq('store_id', store.id)
      .eq('status', 'open')
      .order('due_date', { ascending: true })

    // Fatura cujo reference_month seja o mês atual (br.refMonth) ou vence no mês seguinte (br.nextRefMonth)
    const currentCycleInvoice = (openInvoices || []).find(
      (inv: any) =>
        inv.reference_month === br.refMonth ||
        String(inv.due_date || '').startsWith(br.nextRefMonth)
    )

    if (currentCycleInvoice) {
      await admin
        .from('payment_transactions')
        .update({
          plan_name: `${newRules.name} (Proporcional: ${daysInOldPlan}d ${currentRules.name} + ${daysInNewPlan}d ${newRules.name})`,
          amount: proRataAmount,
          mp_payment_id: null,
          mp_qr_code: null,
          mp_qr_code_base64: null,
          mp_ticket_url: null,
        })
        .eq('id', currentCycleInvoice.id)
    } else {
      // Gera a fatura referente ao mês atual utilizado, com vencimento no mês seguinte
      const dueDay = Math.min(28, Math.max(1, Number(store.due_day || 10)))
      const nextDueDate = `${br.nextRefMonth}-${String(dueDay).padStart(2, '0')}`

      await admin.from('payment_transactions').insert([
        {
          store_id: store.id,
          plan_name: `${newRules.name} (Proporcional: ${daysInOldPlan}d ${currentRules.name} + ${daysInNewPlan}d ${newRules.name})`,
          reference_month: br.refMonth,
          amount: proRataAmount,
          status: 'open',
          payment_method: 'Pix',
          due_date: nextDueDate,
        },
      ])
    }

    // Caso existam parcelas de meses ainda mais futuros (além do mês seguinte), atualiza para o valor cheio do novo plano
    await admin
      .from('payment_transactions')
      .update({
        plan_name: newRules.name,
        amount: newRules.price,
        mp_payment_id: null,
        mp_qr_code: null,
        mp_qr_code_base64: null,
        mp_ticket_url: null,
      })
      .eq('store_id', store.id)
      .eq('status', 'open')
      .gt('reference_month', br.refMonth)

    await admin.from('usage_logs').insert([
      {
        store_id: store.id,
        user_id: user.id,
        action_type: 'plan_upgraded',
        details: `Upgrade para ${newRules.name}. Cobrança proporcional deste ciclo: R$ ${proRataAmount.toFixed(2)} (${daysInOldPlan}d ${currentRules.name} + ${daysInNewPlan}d ${newRules.name}).`,
      },
    ])

    return NextResponse.json({
      success: true,
      mode: 'immediate_upgrade',
      plan: newRules,
      proRata: {
        daysInOldPlan,
        daysInNewPlan,
        amount: proRataAmount,
      },
      message: `Upgrade para ${newRules.name} ativado na hora! Na próxima mensalidade (referente ao uso deste mês), será cobrado o valor proporcional de R$ ${proRataAmount.toFixed(2).replace('.', ',')} (${daysInOldPlan} dias de ${currentRules.name} + ${daysInNewPlan} dias de ${newRules.name}).`,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
