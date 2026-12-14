import { NextResponse } from 'next/server'
import { checkAdminPasswordWithRateLimit } from '../../../../lib/supabaseAdmin'

export async function POST(req: Request) {
  try {
    const { password } = await req.json()
    const check = checkAdminPasswordWithRateLimit(req, String(password || ''))
    if (check.rateLimited) {
      return NextResponse.json(
        { error: 'Muitas tentativas incorretas. Tente novamente em 15 minutos.' },
        { status: 429 }
      )
    }
    if (!check.ok) {
      return NextResponse.json({ error: 'Senha incorreta.' }, { status: 401 })
    }
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 })
  }
}
