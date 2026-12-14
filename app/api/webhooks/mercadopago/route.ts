import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabaseAdmin'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const url = new URL(req.url)
    const body = await req.json().catch(() => ({}))

    const topic = body.type || body.topic || url.searchParams.get('type') || url.searchParams.get('topic')
    const paymentId = body.data?.id || url.searchParams.get('data.id') || url.searchParams.get('id')

    if (topic !== 'payment' || !paymentId) {
      return NextResponse.json({ received: true })
    }

    const admin = getSupabaseAdmin()
    const { data: settings } = await admin
      .from('system_settings')
      .select('mp_access_token')
      .eq('id', 'default')
      .maybeSingle()

    const mpToken = (settings?.mp_access_token || process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim()
    if (!mpToken) return NextResponse.json({ received: true })

    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${mpToken}` },
      cache: 'no-store',
    })

    if (!mpRes.ok) return NextResponse.json({ received: true })
    const mpPayment = await mpRes.json()

    if (mpPayment.status === 'approved' && mpPayment.external_reference) {
      const invoiceId = mpPayment.external_reference
      const { data: invoice } = await admin
        .from('payment_transactions')
        .select('*')
        .eq('id', invoiceId)
        .maybeSingle()

      const paidAmount = Number(mpPayment.transaction_amount || 0)
      const expectedAmount = Number(invoice?.amount || 0)
      if (invoice && invoice.status !== 'paid' && paidAmount + 0.01 >= expectedAmount) {
        const nowIso = new Date().toISOString()
        await admin
          .from('payment_transactions')
          .update({
            status: 'paid',
            paid_at: nowIso,
            payment_method: 'Pix (Mercado Pago)',
            notes: `Pago automaticamente via Mercado Pago (ID: ${paymentId})`,
          })
          .eq('id', invoice.id)

        if (invoice.store_id) {
          await admin.from('subscriptions').upsert(
            [
              {
                store_id: invoice.store_id,
                plan_name: invoice.plan_name || 'Starter',
                amount: Number(invoice.amount || 0),
                status: 'active',
                payment_method: 'Pix (Mercado Pago)',
                current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
                updated_at: nowIso,
              },
            ],
            { onConflict: 'store_id' }
          )
        }
      }
    }

    return NextResponse.json({ received: true })
  } catch {
    return NextResponse.json({ received: true })
  }
}
