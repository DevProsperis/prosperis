import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabaseAdmin'
import { buildPixCopyPasteCode } from '../../../../lib/pix'
import QRCode from 'qrcode'

export const dynamic = 'force-dynamic'

async function markInvoiceAsPaid(admin: any, invoice: any, methodLabel: string) {
  const nowIso = new Date().toISOString()

  await admin
    .from('payment_transactions')
    .update({
      status: 'paid',
      paid_at: nowIso,
      payment_method: methodLabel,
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
          payment_method: methodLabel,
          current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
          updated_at: nowIso,
        },
      ],
      { onConflict: 'store_id' }
    )
  }
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace('Bearer ', '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const body = await req.json()
    const { action, invoice_id } = body
    if (!invoice_id) return NextResponse.json({ error: 'Fatura não informada' }, { status: 400 })

    const { data: invoice, error: invErr } = await admin
      .from('payment_transactions')
      .select('*')
      .eq('id', invoice_id)
      .single()

    if (invErr || !invoice) {
      return NextResponse.json({ error: 'Mensalidade não encontrada' }, { status: 404 })
    }

    const { data: ownerStore } = await admin
      .from('stores')
      .select('id')
      .eq('id', invoice.store_id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!ownerStore) {
      return NextResponse.json({ error: 'Acesso negado a esta fatura.' }, { status: 403 })
    }

    const { data: settings } = await admin
      .from('system_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle()

    const mpToken = (settings?.mp_access_token || process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim()

    // Verificar status de pagamento já gerado no Mercado Pago
    if (action === 'check_status') {
      if (invoice.status === 'paid') {
        return NextResponse.json({ paid: true })
      }
      if (!mpToken || !invoice.mp_payment_id) {
        return NextResponse.json({ paid: false, status: 'pending' })
      }

      const mpCheckRes = await fetch(`https://api.mercadopago.com/v1/payments/${invoice.mp_payment_id}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
        cache: 'no-store',
      })

      if (mpCheckRes.ok) {
        const mpPayment = await mpCheckRes.json()
        const paidAmt = Number(mpPayment.transaction_amount || 0)
        const expectedAmt = Number(invoice.amount || 0)
        if (mpPayment.status === 'approved' && paidAmt + 0.01 >= expectedAmt) {
          await markInvoiceAsPaid(admin, invoice, 'Pix (Mercado Pago)')
          return NextResponse.json({ paid: true })
        }
        return NextResponse.json({ paid: false, status: mpPayment.status })
      }

      return NextResponse.json({ paid: false, status: 'pending' })
    }

    // Impede gerar Pix para fatura já paga, isenta ou zerada
    if (invoice.status === 'paid') {
      return NextResponse.json({ alreadyPaid: true })
    }
    if (invoice.status === 'waived' || Number(invoice.amount || 0) <= 0) {
      return NextResponse.json({ error: 'Esta fatura está isenta ou não possui valor a pagar.' }, { status: 400 })
    }

    // Gerar ou recuperar QR Code Pix
    if (mpToken) {
      // Se já existe um pagamento Pix gerado para esta fatura com o mesmo valor, consulta status e reutiliza
      if (invoice.mp_payment_id && invoice.mp_qr_code && invoice.mp_qr_code_base64) {
        const checkRes = await fetch(`https://api.mercadopago.com/v1/payments/${invoice.mp_payment_id}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
          cache: 'no-store',
        })
        if (checkRes.ok) {
          const existingMp = await checkRes.json()
          const existingPaidAmt = Number(existingMp.transaction_amount || 0)
          if (existingMp.status === 'approved' && existingPaidAmt + 0.01 >= Number(invoice.amount || 0)) {
            await markInvoiceAsPaid(admin, invoice, 'Pix (Mercado Pago)')
            return NextResponse.json({ alreadyPaid: true })
          }
          if (existingMp.status === 'pending') {
            return NextResponse.json({
              mode: 'mercadopago',
              payment_id: invoice.mp_payment_id,
              qr_code: invoice.mp_qr_code,
              qr_code_base64: invoice.mp_qr_code_base64,
              ticket_url: invoice.mp_ticket_url || '',
            })
          }
        }
      }

      const { data: profile } = await admin.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
      const fullName = (profile?.full_name || user.user_metadata?.full_name || 'Cliente Prosperis').trim()
      const nameParts = fullName.split(' ')
      const firstName = nameParts[0] || 'Cliente'
      const lastName = nameParts.slice(1).join(' ') || 'Prosperis'

      const origin = (process.env.NEXT_PUBLIC_SITE_URL || '').trim().replace(/\/$/, '')
      const isPublicHttps = origin.startsWith('https://') && !origin.includes('localhost')

      const mpPayload: any = {
        transaction_amount: Number(Number(invoice.amount || 0).toFixed(2)),
        description: `Prosperis - Mensalidade ${invoice.reference_month} (${invoice.plan_name})`,
        payment_method_id: 'pix',
        external_reference: invoice.id,
        payer: {
          email: user.email,
          first_name: firstName,
          last_name: lastName,
        },
      }

      if (isPublicHttps) {
        mpPayload.notification_url = `${origin}/api/webhooks/mercadopago`
      }

      const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `prosperis-${invoice.id}-${Date.now()}`,
        },
        body: JSON.stringify(mpPayload),
      })

      const mpData = await mpRes.json()
      if (!mpRes.ok) {
        return NextResponse.json(
          { error: `Mercado Pago: ${mpData.message || 'Falha ao gerar cobrança Pix. Verifique o Access Token.'}` },
          { status: 400 }
        )
      }

      const txData = mpData.point_of_interaction?.transaction_data || {}
      const qrCode = txData.qr_code || ''
      const qrCodeBase64 = txData.qr_code_base64 || ''
      const ticketUrl = txData.ticket_url || ''
      const paymentId = String(mpData.id || '')

      await admin
        .from('payment_transactions')
        .update({
          mp_payment_id: paymentId,
          mp_qr_code: qrCode,
          mp_qr_code_base64: qrCodeBase64,
          mp_ticket_url: ticketUrl,
        })
        .eq('id', invoice.id)

      return NextResponse.json({
        mode: 'mercadopago',
        payment_id: paymentId,
        qr_code: qrCode,
        qr_code_base64: qrCodeBase64,
        ticket_url: ticketUrl,
      })
    }

    // Fallback: Pix Estático caso o Access Token do Mercado Pago ainda não tenha sido configurado
    const cfg = settings || {
      pix_key: 'dev.prosperis@gmail.com',
      pix_receiver_name: 'PROSPERIS TECNOLOGIA',
      pix_receiver_city: 'CACHOEIRA DO SUL',
    }
    const txId = `PROSPERIS${(invoice.reference_month || '').replace('-', '')}`
    const brCode = buildPixCopyPasteCode({
      pixKey: cfg.pix_key,
      receiverName: cfg.pix_receiver_name,
      receiverCity: cfg.pix_receiver_city,
      amount: Number(invoice.amount || 0),
      txId,
    })
    const qrDataUrl = await QRCode.toDataURL(brCode, {
      width: 240,
      margin: 2,
      color: { dark: '#064e3b', light: '#ffffff' },
    })

    return NextResponse.json({
      mode: 'static',
      qr_code: brCode,
      qr_code_data_url: qrDataUrl,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
