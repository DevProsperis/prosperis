import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabaseAdmin'

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace('Bearer ', '').trim()
    if (!token) return NextResponse.json({ ok: false }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user } } = await admin.auth.getUser(token)
    if (!user) return NextResponse.json({ ok: false }, { status: 401 })

    const { store_id, action_type, details } = await req.json()
    if (!store_id || !action_type) return NextResponse.json({ ok: false }, { status: 400 })

    await Promise.all([
      admin.from('usage_logs').insert([
        {
          store_id,
          user_id: user.id,
          action_type,
          details: details || '',
        },
      ]),
      admin
        .from('profiles')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('id', user.id),
    ])

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ ok: false })
  }
}
