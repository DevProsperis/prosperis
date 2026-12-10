import { NextResponse } from 'next/server'
import { MASTER_PASSWORD } from '../../../../lib/supabaseAdmin'

export async function POST(req: Request) {
  try {
    const { password } = await req.json()
    if (!password || password !== MASTER_PASSWORD) {
      return NextResponse.json({ error: 'Senha incorreta.' }, { status: 401 })
    }
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 })
  }
}
