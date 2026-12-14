import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { generateAssistantReply } from '../../../../lib/assistantEngine'
import { resolvePlanRules } from '../../../../lib/plansConfig'
import { checkStoreBillingBlock } from '../../../../lib/billingGuard'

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

  const { data: storeByOwner } = await supabase
    .from('stores')
    .select('id, name')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (storeByOwner) return { userId, storeId: storeByOwner.id, storeName: storeByOwner.name, supabase }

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
    const simulationId = body?.simulationId ? String(body.simulationId) : null
    const leadTime = body?.leadTime ? Number(body.leadTime) : null

    if (!message) {
      return NextResponse.json({ error: 'Mensagem vazia' }, { status: 400 })
    }
    if (message.length > 2000) {
      return NextResponse.json({ error: 'Mensagem muito longa (máximo de 2.000 caracteres).' }, { status: 400 })
    }

    const billingCheck = await checkStoreBillingBlock(ctx.storeId)
    if (billingCheck.blocked) {
      return NextResponse.json(
        { error: billingCheck.reason },
        { status: 403 }
      )
    }

    // Verifica limite mensal de consultas IA do plano ativo
    const now = new Date()
    const brNow = new Date(now.getTime() - 3 * 60 * 60 * 1000)
    const monthStartIso = new Date(Date.UTC(brNow.getUTCFullYear(), brNow.getUTCMonth(), 1, 3, 0, 0)).toISOString()

    const [{ data: subscription }, { count: monthAiCount }] = await Promise.all([
      ctx.supabase.from('subscriptions').select('plan_name').eq('store_id', ctx.storeId).maybeSingle(),
      ctx.supabase
        .from('assistant_messages')
        .select('*', { count: 'exact', head: true })
        .eq('store_id', ctx.storeId)
        .eq('role', 'user')
        .gte('created_at', monthStartIso),
    ])

    const planRules = resolvePlanRules(subscription?.plan_name || 'Basic')
    if (!planRules.isUnlimitedAi && (monthAiCount || 0) >= planRules.max_ai_queries) {
      return NextResponse.json(
        {
          error: `Você atingiu o limite mensal de ${planRules.max_ai_queries} consultas no Assistente IA do plano ${planRules.name}. Aumente seu plano em "Minha Conta" para liberar mais perguntas.`,
        },
        { status: 403 }
      )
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

    await ctx.supabase.from('assistant_messages').insert({
      store_id: ctx.storeId,
      user_id: ctx.userId,
      channel: 'web',
      role: 'user',
      content: message,
    })

    const reply = await generateAssistantReply({
      storeId: ctx.storeId,
      userMessage: message,
      recentHistory,
      simulationId,
      leadTime,
    })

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
