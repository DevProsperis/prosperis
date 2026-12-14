import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../lib/supabaseAdmin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const ctx = await verifyAdminRequest(req)
    if (!ctx) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 })
    const { admin } = ctx

    const [
      { data: plans },
      { data: subscriptions },
      { data: stores },
      { data: payments },
      { data: pixSettings },
    ] = await Promise.all([
      admin.from('plans').select('*').eq('is_active', true).order('price_monthly', { ascending: true }),
      admin.from('subscriptions').select('*').order('updated_at', { ascending: false }),
      admin.from('stores').select('id, name, cnpj, city, user_id'),
      admin.from('payment_transactions').select('*').order('created_at', { ascending: false }).limit(30),
      admin.from('system_settings').select('*').eq('id', 'default').maybeSingle(),
    ])

    const enrichedSubs = (subscriptions || []).map((sub: any) => ({
      ...sub,
      store: (stores || []).find((st: any) => st.id === sub.store_id) || null,
    }))

    const enrichedPayments = (payments || []).map((tx: any) => ({
      ...tx,
      store: (stores || []).find((st: any) => st.id === tx.store_id) || null,
    }))

    return NextResponse.json({
      plans: plans || [],
      subscriptions: enrichedSubs,
      payments: enrichedPayments,
      pix: {
        pix_key: pixSettings?.pix_key || 'dev.prosperis@gmail.com',
        pix_key_type: pixSettings?.pix_key_type || 'E-mail',
        pix_receiver_name: pixSettings?.pix_receiver_name || 'PROSPERIS TECNOLOGIA',
        pix_receiver_city: pixSettings?.pix_receiver_city || 'CACHOEIRA DO SUL',
        pix_bank_name: pixSettings?.pix_bank_name || 'Mercado Pago',
        mp_connected: Boolean(pixSettings?.mp_access_token),
        mp_access_token: '',
      },
    })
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

    if (body.action === 'save_mercadopago') {
      const { error } = await admin.from('system_settings').upsert([
        {
          id: 'default',
          mp_access_token: (body.mp_access_token || '').trim(),
          mp_enabled: Boolean((body.mp_access_token || '').trim()),
          updated_at: new Date().toISOString(),
        },
      ])
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true })
    }

    if (body.action === 'save_pix') {
      const { error } = await admin.from('system_settings').upsert([
        {
          id: 'default',
          pix_key: (body.pix_key || '').trim(),
          pix_key_type: body.pix_key_type || 'Chave Aleatória',
          pix_receiver_name: (body.pix_receiver_name || 'PROSPERIS').trim(),
          pix_receiver_city: (body.pix_receiver_city || 'CACHOEIRA DO SUL').trim(),
          pix_bank_name: (body.pix_bank_name || '').trim(),
          updated_at: new Date().toISOString(),
        },
      ])
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true })
    }

    if (body.action === 'create_plan') {
      const { error } = await admin.from('plans').insert([{
        name: body.name,
        price_monthly: Number(body.price_monthly || 0),
        max_products: Number(body.max_products || 150),
        max_simulations: Number(body.max_simulations || 4),
        max_ai_queries: Number(body.max_ai_queries || 30),
        ai_whatsapp_enabled: false,
        description: body.description || '',
        is_active: true,
      }])
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true })
    }

    if (body.action === 'update_plan') {
      const { error } = await admin.from('plans').update({
        name: body.name,
        price_monthly: Number(body.price_monthly || 0),
        max_products: Number(body.max_products || 150),
        max_simulations: Number(body.max_simulations || 4),
        max_ai_queries: Number(body.max_ai_queries || 30),
        ai_whatsapp_enabled: false,
        description: body.description || '',
        is_active: body.is_active !== undefined ? Boolean(body.is_active) : true,
      }).eq('id', body.id)
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true })
    }

    if (body.action === 'delete_plan') {
      const { error } = await admin.from('plans').update({ is_active: false }).eq('id', body.id)
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
