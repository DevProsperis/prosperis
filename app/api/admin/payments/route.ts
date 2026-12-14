import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../lib/supabaseAdmin'

export const dynamic = 'force-dynamic'

export async function PATCH(req: Request) {
  try {
    const ctx = await verifyAdminRequest(req)
    if (!ctx) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 })
    const { admin } = ctx

    const body = await req.json()
    const { id, status, payment_method, paid_at } = body

    if (!id || !['paid', 'open', 'waived'].includes(status)) {
      return NextResponse.json({ error: 'Parâmetros inválidos.' }, { status: 400 })
    }

    const updatePayload: any = {
      status,
      payment_method: payment_method || 'Pix',
      paid_at: status === 'paid' ? (paid_at || new Date().toISOString()) : null,
    }

    if (status !== 'paid') {
      updatePayload.mp_payment_id = null
      updatePayload.mp_qr_code = null
      updatePayload.mp_qr_code_base64 = null
      updatePayload.mp_ticket_url = null
    }

    const { data: updated, error } = await admin
      .from('payment_transactions')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single()

    if (error || !updated) {
      return NextResponse.json({ error: error?.message || 'Lançamento não encontrado.' }, { status: 400 })
    }

    if (status === 'paid' && updated.store_id) {
      await admin.from('subscriptions').upsert(
        [{
          store_id: updated.store_id,
          plan_name: updated.plan_name || 'Basic',
          amount: Number(updated.amount || 0),
          status: 'active',
          payment_method: updatePayload.payment_method,
          current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
          updated_at: new Date().toISOString(),
        }],
        { onConflict: 'store_id' }
      )
    }

    return NextResponse.json({ success: true, transaction: updated })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
