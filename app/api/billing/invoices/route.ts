import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabaseAdmin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace('Bearer ', '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const { data: profile } = await admin.from('profiles').select('store_id').eq('id', user.id).maybeSingle()
    let storeId = profile?.store_id || null

    if (!storeId) {
      const { data: store } = await admin
        .from('stores')
        .select('id')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      storeId = store?.id || null
    }

    const { data: pixSettings } = await admin
      .from('system_settings')
      .select('pix_key, pix_key_type, pix_receiver_name, pix_receiver_city, pix_bank_name')
      .eq('id', 'default')
      .maybeSingle()

    if (!storeId) {
      return NextResponse.json({ invoices: [], pix: pixSettings || null })
    }

    const { data: invoices } = await admin
      .from('payment_transactions')
      .select('*')
      .eq('store_id', storeId)
      .order('due_date', { ascending: true })

    return NextResponse.json({
      invoices: invoices || [],
      pix: pixSettings || {
        pix_key: 'dev.prosperis@gmail.com',
        pix_key_type: 'E-mail',
        pix_receiver_name: 'PROSPERIS TECNOLOGIA',
        pix_receiver_city: 'CACHOEIRA DO SUL',
        pix_bank_name: 'Instituição Financeira',
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace('Bearer ', '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user } } = await admin.auth.getUser(token)
    if (!user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const { invoice_id } = await req.json()
    if (!invoice_id) return NextResponse.json({ error: 'Fatura não informada' }, { status: 400 })

    const { data: current } = await admin
      .from('payment_transactions')
      .select('notes, store_id')
      .eq('id', invoice_id)
      .maybeSingle()

    if (!current) return NextResponse.json({ error: 'Fatura não encontrada' }, { status: 404 })
    const { data: ownerStore } = await admin
      .from('stores')
      .select('id')
      .eq('id', current.store_id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!ownerStore) return NextResponse.json({ error: 'Acesso negado' }, { status: 403 })

    const nowText = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
    const updatedNotes = current?.notes
      ? `${current.notes} | Comprovante Pix informado pelo cliente em ${nowText}`
      : `Comprovante Pix informado pelo cliente em ${nowText}`

    await admin
      .from('payment_transactions')
      .update({
        notified_paid_at: new Date().toISOString(),
        notes: updatedNotes,
      })
      .eq('id', invoice_id)

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
