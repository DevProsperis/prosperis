import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { generateAssistantReply } from '../../../../lib/assistantEngine'

export const dynamic = 'force-dynamic'

function getServiceSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )
}

async function resolveUserAndStore(req: Request) {
  const authHeader = req.headers.get('authorization') || ''
  const token = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!token) return null

  const supabase = getServiceSupabase()
  const { data: userData, error } = await supabase.auth.getUser(token)
  if (error || !userData?.user) return null

  const userId = userData.user.id
  const { data: storeByOwner } = await supabase
    .from('stores')
    .select('id, name')
    .eq('user_id', userId)
    .maybeSingle()

  if (storeByOwner) return { userId, storeId: storeByOwner.id, storeName: storeByOwner.name, supabase }

  const { data: profile } = await supabase
    .from('profiles')
    .select('store_id')
    .eq('id', userId)
    .maybeSingle()

  if (profile?.store_id) {
    const { data: store } = await supabase
      .from('stores')
      .select('id, name')
      .eq('id', profile.store_id)
      .maybeSingle()
    if (store) return { userId, storeId: store.id, storeName: store.name, supabase }
  }

  return null
}

export async function GET(req: Request) {
  try {
    const ctx = await resolveUserAndStore(req)
    if (!ctx) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const { data: messages, error } = await ctx.supabase
      .from('assistant_messages')
      .select('id, role, content, channel, created_at')
      .eq('store_id', ctx.storeId)
      .order('created_at', { ascending: true })
      .limit(60)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ storeName: ctx.storeName, messages: messages || [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await resolveUserAndStore(req)
    if (!ctx) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const body = await req.json()
    const message = String(body?.message || '').trim()
    if (!message) {
      return NextResponse.json({ error: 'Mensagem vazia' }, { status: 400 })
    }

    // Busca últimas mensagens para contexto da conversa
    const { data: historyRows } = await ctx.supabase
      .from('assistant_messages')
      .select('role, content')
      .eq('store_id', ctx.storeId)
      .order('created_at', { ascending: false })
      .limit(10)

    const recentHistory = (historyRows || []).reverse() as Array<{
      role: 'user' | 'assistant'
      content: string
    }>

    // Salva pergunta do lojista
    await ctx.supabase.from('assistant_messages').insert({
      store_id: ctx.storeId,
      user_id: ctx.userId,
      channel: 'web',
      role: 'user',
      content: message,
    })

    // Gera resposta com os dados reais da loja
    const reply = await generateAssistantReply({
      storeId: ctx.storeId,
      userMessage: message,
      recentHistory,
    })

    // Salva resposta da IA
    const { data: savedAssistant } = await ctx.supabase
      .from('assistant_messages')
      .insert({
        store_id: ctx.storeId,
        user_id: ctx.userId,
        channel: 'web',
        role: 'assistant',
        content: reply,
      })
      .select('id, role, content, channel, created_at')
      .single()

    return NextResponse.json({ reply, message: savedAssistant })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
