import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../../lib/supabaseAdmin'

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
    const { data: store } = await admin.from('stores').select('*').eq('user_id', userId).maybeSingle()
    const { data: plans } = await admin.from('plans').select('*').order('price_monthly', { ascending: true })

    let subscription = null
    let payments: any[] = []
    let usage = { products: 0, sales: 0, simulations: 0 }
    let logs: any[] = []

    if (store) {
      const [
        { data: sub },
        { data: txs },
        { count: pCount },
        { count: sCount },
        { count: simCount },
        { data: uLogs },
      ] = await Promise.all([
        admin.from('subscriptions').select('*').eq('store_id', store.id).maybeSingle(),
        admin
          .from('payment_transactions')
          .select('*')
          .eq('store_id', store.id)
          .order('reference_month', { ascending: true }),
        admin.from('products').select('*', { count: 'exact', head: true }).eq('store_id', store.id),
        admin.from('sales_history').select('*', { count: 'exact', head: true }).eq('store_id', store.id),
        admin.from('inventory_simulations').select('*', { count: 'exact', head: true }).eq('store_id', store.id),
        admin.from('usage_logs').select('*').eq('store_id', store.id).order('created_at', { ascending: false }).limit(20),
      ])

      subscription = sub
      payments = txs || []
      usage = { products: pCount || 0, sales: sCount || 0, simulations: simCount || 0 }
      logs = uLogs || []
    }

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

    // 1. Redefinição de Senha Direta
    if (body.action === 'reset_password') {
      if (!body.new_password || body.new_password.length < 6) {
        return NextResponse.json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' }, { status: 400 })
      }
      const { error } = await admin.auth.admin.updateUserById(userId, { password: body.new_password })
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true, message: 'Senha atualizada com sucesso.' })
    }

    // 2. Enviar Link de Recuperação de Senha por E-mail
    if (body.action === 'send_reset_email') {
      const { data: uData } = await admin.auth.admin.getUserById(userId)
      if (!uData?.user?.email) return NextResponse.json({ error: 'E-mail não encontrado.' }, { status: 400 })
      const { error } = await admin.auth.resetPasswordForEmail(uData.user.email)
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true, message: `Link enviado para ${uData.user.email}.` })
    }

    // 3. Atualizar Todos os Dados do Cliente e Estabelecimento
    if (body.action === 'update_profile') {
      const { email, full_name, cpf, phone, notes, role, status, store } = body

      const authUpdates: any = { user_metadata: { full_name } }
      if (email) authUpdates.email = email
      authUpdates.ban_duration = status === 'blocked' ? '87600h' : 'none'

      const { error: authErr } = await admin.auth.admin.updateUserById(userId, authUpdates)
      if (authErr) return NextResponse.json({ error: authErr.message }, { status: 400 })

      let storeId = store?.id || null

      if (store && store.name) {
        const storePayload = {
          user_id: userId,
          name: store.name,
          cnpj: store.cnpj || '',
          phone_whatsapp: store.phone_whatsapp || '',
          zip_code: store.zip_code || '',
          street: store.street || '',
          street_number: store.street_number || '',
          neighborhood: store.neighborhood || '',
          city: store.city || '',
          state_uf: store.state_uf || '',
          due_day: Number(store.due_day || 10),
          notes: store.notes || '',
        }

        if (store.id) {
          const { error: stErr } = await admin.from('stores').update(storePayload).eq('id', store.id)
          if (stErr) return NextResponse.json({ error: stErr.message }, { status: 400 })
        } else {
          const { data: createdStore, error: stErr } = await admin
            .from('stores')
            .insert([storePayload])
            .select()
            .single()
          if (stErr) return NextResponse.json({ error: stErr.message }, { status: 400 })
          storeId = createdStore?.id || null
        }
      }

      const { error: profErr } = await admin.from('profiles').upsert([
        {
          id: userId,
          store_id: storeId,
          full_name,
          email,
          cpf: cpf || '',
          phone: phone || '',
          notes: notes || '',
          role: role || 'admin',
          status: status || 'active',
        },
      ])
      if (profErr) return NextResponse.json({ error: profErr.message }, { status: 400 })

      return NextResponse.json({ success: true })
    }

    // 4. Atualizar Configuração da Assinatura / Plano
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

      return NextResponse.json({ success: true })
    }

    // 5. Gerar Carnê Anual (12 Meses) ou Mês Avulso (Estilo MK-AUTH)
    if (body.action === 'generate_carne') {
      const { store_id, year, plan_name, amount, due_day, payment_method, single_month } = body
      if (!store_id) return NextResponse.json({ error: 'Usuário sem loja vinculada.' }, { status: 400 })

      const { data: sub } = await admin.from('subscriptions').select('id').eq('store_id', store_id).maybeSingle()
      const { data: existingTxs } = await admin
        .from('payment_transactions')
        .select('reference_month')
        .eq('store_id', store_id)
        .like('reference_month', `${year}-%`)

      const existingSet = new Set((existingTxs || []).map((t: any) => t.reference_month))
      const monthsToGenerate = single_month ? [Number(single_month)] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      const safeDay = Math.min(28, Math.max(1, Number(due_day || 10)))

      const toInsert: any[] = []
      for (const m of monthsToGenerate) {
        const mm = String(m).padStart(2, '0')
        const refMonth = `${year}-${mm}`
        if (!existingSet.has(refMonth)) {
          const dd = String(safeDay).padStart(2, '0')
          toInsert.push({
            store_id,
            subscription_id: sub?.id || null,
            reference_month: refMonth,
            due_date: `${year}-${mm}-${dd}`,
            plan_name: plan_name || 'Starter',
            amount: Number(amount || 0),
            status: 'open',
            payment_method: payment_method || 'Pix',
            paid_at: null,
          })
        }
      }

      if (toInsert.length > 0) {
        const { error } = await admin.from('payment_transactions').insert(toInsert)
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      }

      return NextResponse.json({ success: true, created: toInsert.length })
    }

    // 6. Dar Baixa / Estornar / Isentar Mensalidade Específica
    if (body.action === 'set_month_status') {
      const { store_id, invoice_id, reference_month, due_date, plan_name, amount, status, payment_method, paid_at, notes } = body
      if (!store_id) return NextResponse.json({ error: 'Usuário sem loja vinculada.' }, { status: 400 })

      const payload: any = {
        store_id,
        reference_month,
        due_date: due_date || `${reference_month}-10`,
        plan_name: plan_name || 'Starter',
        amount: Number(amount || 0),
        status,
        payment_method: payment_method || 'Pix',
        paid_at: status === 'paid' ? (paid_at || new Date().toISOString()) : null,
        notes: notes || '',
      }

      if (invoice_id) {
        const { error } = await admin.from('payment_transactions').update(payload).eq('id', invoice_id)
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      } else {
        const { error } = await admin.from('payment_transactions').insert([payload])
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      }

      // Se deu baixa como pago, garante assinatura ativa
      if (status === 'paid') {
        await admin.from('subscriptions').upsert(
          [
            {
              store_id,
              plan_name: plan_name || 'Starter',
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
