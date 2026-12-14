import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../../lib/supabaseAdmin'
import { buildYearScheduleForUser, sanitizeDigits } from '../../../../../lib/billing'
import { resolvePlanRules } from '../../../../../lib/plansConfig'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await verifyAdminRequest(req)
    if (!ctx) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 })
    const { admin } = ctx
    const userId = params.id

    const { data: authData, error: authErr } = await admin.auth.admin.getUserById(userId)
    if (authErr || !authData.user) {
      return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 })
    }

    const u = authData.user
    const { data: profile } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle()

    let store = null
    if (profile?.store_id) {
      const { data: storeById } = await admin.from('stores').select('*').eq('id', profile.store_id).maybeSingle()
      store = storeById
    }
    if (!store) {
      const { data: storeByUser } = await admin
        .from('stores')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      store = storeByUser
    }

    const { data: plans } = await admin.from('plans').select('*').order('price_monthly', { ascending: true })

    let subscription = null
    let payments: any[] = []
    let usage = {
      products: 0,
      sales: 0,
      simulations: 0,
      simulations_month: 0,
      ai_queries_month: 0,
      ai_queries_total: 0,
    }
    let logs: any[] = []

    const now = new Date()
    const monthStartIso = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()

    if (store) {
      const [
        { data: sub },
        { data: txs },
        { count: simTotalCount },
        { count: simMonthCount },
        { count: loggedSimMonthCount },
        { count: aiMonthCount },
        { count: aiTotalCount },
        { data: uLogs },
      ] = await Promise.all([
        admin.from('subscriptions').select('*').eq('store_id', store.id).maybeSingle(),
        admin
          .from('payment_transactions')
          .select('*')
          .eq('store_id', store.id)
          .order('reference_month', { ascending: true }),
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
        admin
          .from('assistant_messages')
          .select('*', { count: 'exact', head: true })
          .eq('store_id', store.id)
          .eq('role', 'user'),
        admin.from('usage_logs').select('*').eq('store_id', store.id).order('created_at', { ascending: false }).limit(20),
      ])

      subscription = sub
      payments = txs || []
      usage = {
        products: 0,
        sales: 0,
        simulations: simTotalCount || 0,
        simulations_month: Math.max(simMonthCount || 0, loggedSimMonthCount || 0),
        ai_queries_month: aiMonthCount || 0,
        ai_queries_total: aiTotalCount || 0,
      }
      logs = uLogs || []
    }

    const matchedDbPlan =
      (plans || []).find((p: any) => p.id === subscription?.plan_id) ||
      (plans || []).find((p: any) => String(p.name || '').toLowerCase() === String(subscription?.plan_name || '').toLowerCase())

    const planRules = resolvePlanRules(subscription?.plan_name || matchedDbPlan?.name || 'Basic', matchedDbPlan)

    return NextResponse.json({
      user: {
        id: u.id,
        email: u.email,
        full_name: profile?.full_name || u.user_metadata?.full_name || u.email?.split('@')[0],
        cpf: profile?.cpf || '',
        phone: profile?.phone || '',
        notes: profile?.notes || '',
        role: profile?.role || 'admin',
        status: u.banned_until ? 'blocked' : (profile?.status || 'active'),
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
      },
      store,
      subscription,
      planRules,
      payments,
      plans: plans || [],
      usage,
      logs,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await verifyAdminRequest(req)
    if (!ctx) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 })
    const { admin } = ctx
    const userId = params.id
    const body = await req.json()

    if (body.action === 'reset_password') {
      if (!body.new_password || body.new_password.length < 6) {
        return NextResponse.json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' }, { status: 400 })
      }
      const { error } = await admin.auth.admin.updateUserById(userId, { password: body.new_password })
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true, message: 'Senha atualizada com sucesso.' })
    }

    if (body.action === 'send_reset_email') {
      const { data: uData } = await admin.auth.admin.getUserById(userId)
      if (!uData?.user?.email) return NextResponse.json({ error: 'E-mail não encontrado.' }, { status: 400 })
      const { error } = await admin.auth.resetPasswordForEmail(uData.user.email)
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true, message: `Link enviado para ${uData.user.email}.` })
    }

    if (body.action === 'update_profile') {
      const { email, full_name, cpf, phone, notes, role, status, store } = body

      const authUpdates: any = { user_metadata: { full_name } }
      if (email) authUpdates.email = email
      authUpdates.ban_duration = status === 'blocked' ? '87600h' : 'none'

      const { error: authErr } = await admin.auth.admin.updateUserById(userId, authUpdates)
      if (authErr) return NextResponse.json({ error: authErr.message }, { status: 400 })

      const { data: currentProfile } = await admin.from('profiles').select('store_id').eq('id', userId).maybeSingle()
      const { data: existingStore } = await admin
        .from('stores')
        .select('id')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      let storeId = store?.id || currentProfile?.store_id || existingStore?.id || null

      if (store && (store.name || storeId)) {
        const cleanCnpj = sanitizeDigits(store.cnpj || '') || `ISENTO-${userId.slice(0, 8)}`
        const storePayload = {
          user_id: userId,
          name: store.name || 'Loja Sem Nome',
          cnpj: cleanCnpj,
          phone_whatsapp: sanitizeDigits(store.phone_whatsapp || ''),
          zip_code: store.zip_code || '',
          street: store.street || '',
          street_number: store.street_number || '',
          neighborhood: store.neighborhood || '',
          city: store.city || '',
          state_uf: store.state_uf || '',
          due_day: Number(store.due_day || 1),
          notes: store.notes || '',
        }

        if (storeId) {
          const { error: stErr } = await admin.from('stores').update(storePayload).eq('id', storeId)
          if (stErr) {
            const msg = stErr.message.includes('stores_cnpj_key')
              ? 'Este CNPJ já está cadastrado em outra loja. Informe um CNPJ diferente.'
              : stErr.message
            return NextResponse.json({ error: msg }, { status: 400 })
          }
        } else {
          const { data: createdStore, error: stErr } = await admin
            .from('stores')
            .insert([storePayload])
            .select()
            .single()
          if (stErr) {
            const msg = stErr.message.includes('stores_cnpj_key')
              ? 'Este CNPJ já está cadastrado em outra loja. Informe um CNPJ diferente.'
              : stErr.message
            return NextResponse.json({ error: msg }, { status: 400 })
          }
          storeId = createdStore?.id || null
        }
      }

      const { error: profErr } = await admin.from('profiles').upsert([
        {
          id: userId,
          store_id: storeId,
          full_name,
          email,
          cpf: sanitizeDigits(cpf || ''),
          phone: sanitizeDigits(phone || ''),
          notes: notes || '',
          role: role || 'admin',
          status: status || 'active',
        },
      ])
      if (profErr) return NextResponse.json({ error: profErr.message }, { status: 400 })

      return NextResponse.json({ success: true, store_id: storeId })
    }

    if (body.action === 'reset_monthly_usage') {
      const { store_id } = body
      if (!store_id) return NextResponse.json({ error: 'Usuário sem loja vinculada.' }, { status: 400 })

      const now = new Date()
      const brNow = new Date(now.getTime() - 3 * 60 * 60 * 1000)
      const monthStartIso = new Date(Date.UTC(brNow.getUTCFullYear(), brNow.getUTCMonth(), 1, 3, 0, 0)).toISOString()

      await Promise.all([
        admin
          .from('inventory_simulations')
          .delete()
          .eq('store_id', store_id)
          .gte('created_at', monthStartIso),
        admin
          .from('usage_logs')
          .delete()
          .eq('store_id', store_id)
          .in('action_type', ['create_simulation', 'reimport_spreadsheets', 'import_spreadsheets'])
          .gte('created_at', monthStartIso),
        admin
          .from('assistant_messages')
          .delete()
          .eq('store_id', store_id)
          .gte('created_at', monthStartIso),
      ])

      return NextResponse.json({ success: true })
    }

    if (body.action === 'update_subscription') {
      const { store_id, plan_id, plan_name, amount, status, payment_method, due_day } = body
      if (!store_id) return NextResponse.json({ error: 'Usuário sem loja vinculada.' }, { status: 400 })

      await admin.from('subscriptions').upsert(
        [
          {
            store_id,
            plan_id: plan_id || null,
            plan_name,
            amount: Number(amount || 0),
            status,
            payment_method: payment_method || 'Pix',
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'store_id' }
      )

      if (due_day) {
        await admin.from('stores').update({ due_day: Number(due_day) }).eq('id', store_id)
      }

      // Atualiza automaticamente parcelas futuras em aberto com o novo plano e valor
      const todayStr = new Date().toISOString().split('T')[0]
      await admin
        .from('payment_transactions')
        .update({
          plan_name,
          amount: Number(amount || 0),
          mp_payment_id: null,
          mp_qr_code: null,
          mp_qr_code_base64: null,
          mp_ticket_url: null,
        })
        .eq('store_id', store_id)
        .eq('status', 'open')
        .gte('due_date', todayStr)

      return NextResponse.json({ success: true })
    }

    if (body.action === 'generate_carne') {
      const { store_id, year, plan_name, amount, due_day, payment_method, single_month } = body
      if (!store_id) return NextResponse.json({ error: 'Usuário sem loja vinculada.' }, { status: 400 })

      const { data: authData } = await admin.auth.admin.getUserById(userId)
      const createdAtIso = authData?.user?.created_at || null

      const schedule = buildYearScheduleForUser({
        createdAtIso,
        targetYear: Number(year),
        monthlyPrice: Number(amount || 0),
        dueDay: Number(due_day || 10),
        singleMonth: single_month ? Number(single_month) : null,
      })

      if (schedule.error) {
        return NextResponse.json({ error: schedule.error }, { status: 400 })
      }

      const { data: sub } = await admin.from('subscriptions').select('id').eq('store_id', store_id).maybeSingle()
      const { data: existingTxs } = await admin
        .from('payment_transactions')
        .select('reference_month')
        .eq('store_id', store_id)
        .like('reference_month', `${year}-%`)

      const existingSet = new Set((existingTxs || []).map((t: any) => t.reference_month))

      const toInsert = schedule.items
        .filter((item) => !existingSet.has(item.reference_month))
        .map((item) => ({
          store_id,
          subscription_id: sub?.id || null,
          reference_month: item.reference_month,
          due_date: item.due_date,
          plan_name: plan_name || 'Basic',
          amount: item.amount,
          status: item.status,
          payment_method: payment_method || 'Pix',
          paid_at: null,
          notes: item.notes,
        }))

      if (toInsert.length > 0) {
        const { error } = await admin.from('payment_transactions').insert(toInsert)
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      }

      return NextResponse.json({ success: true, created: toInsert.length })
    }

    if (body.action === 'reset_to_default') {
      const { store_id, year, single_month, plan_name, amount, due_day, payment_method } = body
      if (!store_id) return NextResponse.json({ error: 'Usuário sem loja vinculada.' }, { status: 400 })

      const { data: authData } = await admin.auth.admin.getUserById(userId)
      const createdAtIso = authData?.user?.created_at || null

      const schedule = buildYearScheduleForUser({
        createdAtIso,
        targetYear: Number(year),
        monthlyPrice: Number(amount || 0),
        dueDay: Number(due_day || 10),
        singleMonth: single_month ? Number(single_month) : null,
      })

      if (schedule.error) {
        return NextResponse.json({ error: schedule.error }, { status: 400 })
      }

      const { data: sub } = await admin.from('subscriptions').select('id').eq('store_id', store_id).maybeSingle()

      for (const item of schedule.items) {
        const { data: existing } = await admin
          .from('payment_transactions')
          .select('id')
          .eq('store_id', store_id)
          .eq('reference_month', item.reference_month)
          .maybeSingle()

        const resetPayload: any = {
          store_id,
          subscription_id: sub?.id || null,
          reference_month: item.reference_month,
          due_date: item.due_date,
          plan_name: plan_name || 'Basic',
          amount: item.amount,
          status: item.status,
          payment_method: payment_method || 'Pix',
          paid_at: null,
          notified_paid_at: null,
          notes: item.notes,
          mp_payment_id: null,
          mp_qr_code: null,
          mp_qr_code_base64: null,
          mp_ticket_url: null,
        }

        if (existing?.id) {
          const { error } = await admin.from('payment_transactions').update(resetPayload).eq('id', existing.id)
          if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        } else {
          const { error } = await admin.from('payment_transactions').insert([resetPayload])
          if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        }
      }

      return NextResponse.json({ success: true, count: schedule.items.length })
    }

    if (body.action === 'set_month_status') {
      const { store_id, invoice_id, reference_month, due_date, plan_name, amount, status, payment_method, paid_at, notes } = body
      if (!store_id) return NextResponse.json({ error: 'Usuário sem loja vinculada.' }, { status: 400 })

      const { data: sub } = await admin.from('subscriptions').select('id').eq('store_id', store_id).maybeSingle()

      const payload: any = {
        store_id,
        subscription_id: sub?.id || null,
        reference_month,
        due_date: due_date || `${reference_month}-10`,
        plan_name: plan_name || 'Basic',
        amount: Number(amount || 0),
        status,
        payment_method: payment_method || 'Pix',
        paid_at: status === 'paid' ? (paid_at || new Date().toISOString()) : null,
        notes: notes !== undefined ? notes : '',
      }

      if (status !== 'paid') {
        payload.mp_payment_id = null
        payload.mp_qr_code = null
        payload.mp_qr_code_base64 = null
        payload.mp_ticket_url = null
      }

      let targetId = invoice_id || null
      if (!targetId) {
        const { data: existing } = await admin
          .from('payment_transactions')
          .select('id')
          .eq('store_id', store_id)
          .eq('reference_month', reference_month)
          .maybeSingle()
        targetId = existing?.id || null
      }

      if (targetId) {
        const { error } = await admin.from('payment_transactions').update(payload).eq('id', targetId)
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      } else {
        const { error } = await admin.from('payment_transactions').insert([payload])
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      }

      if (status === 'paid') {
        await admin.from('subscriptions').upsert(
          [
            {
              store_id,
              plan_name: plan_name || 'Basic',
              amount: Number(amount || 0),
              status: 'active',
              payment_method: payment_method || 'Pix',
              current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
          { onConflict: 'store_id' }
        )
      }

      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await verifyAdminRequest(req)
    if (!ctx) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 })
    const { admin } = ctx

    const { error } = await admin.auth.admin.deleteUser(params.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
