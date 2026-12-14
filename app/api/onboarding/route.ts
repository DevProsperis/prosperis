import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin'
import {
  buildYearScheduleForUser,
  getBrazilDateParts,
  isValidCNPJ,
  isValidCPF,
  sanitizeDigits,
} from '../../../lib/billing'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace('Bearer ', '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const body = await req.json()
    const {
      full_name,
      cpf,
      phone,
      store_name,
      cnpj,
      phone_whatsapp,
      zip_code,
      street,
      street_number,
      neighborhood,
      city,
      state_uf,
      plan_name,
    } = body

    const cleanCpf = sanitizeDigits(cpf || '')
    const cleanCnpj = sanitizeDigits(cnpj || '')
    const cleanPhone = sanitizeDigits(phone_whatsapp || phone || '')
    const normalizedEmail = String(user.email || '').trim().toLowerCase()

    // 1. Validação estrita de preenchimento obrigatório
    if (!full_name || String(full_name).trim().length < 3) {
      return NextResponse.json({ error: 'Informe seu nome completo.' }, { status: 400 })
    }
    if (!cleanCpf || !isValidCPF(cleanCpf)) {
      return NextResponse.json({ error: 'CPF inválido. Verifique os 11 dígitos.' }, { status: 400 })
    }
    if (!cleanCnpj || !isValidCNPJ(cleanCnpj)) {
      return NextResponse.json({ error: 'CNPJ inválido. Verifique os 14 dígitos.' }, { status: 400 })
    }
    if (!store_name || !city) {
      return NextResponse.json({ error: 'Nome da loja e cidade são obrigatórios.' }, { status: 400 })
    }
    if (cleanPhone.length < 10) {
      return NextResponse.json({ error: 'Informe um WhatsApp válido com DDD.' }, { status: 400 })
    }

    // 2. Verifica se o usuário atual já possui loja
    const { data: existingStore } = await admin
      .from('stores')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (existingStore) {
      return NextResponse.json({ store: existingStore })
    }

    // 3. Bloqueio de duplicidade: apenas 1 cadastro por CPF, 1 por CNPJ e 1 por e-mail
    const [{ data: existingCpf }, { data: existingCnpj }, { data: existingEmail }] = await Promise.all([
      admin.from('profiles').select('id').eq('cpf', cleanCpf).neq('id', user.id).limit(1).maybeSingle(),
      admin.from('stores').select('id').eq('cnpj', cleanCnpj).limit(1).maybeSingle(),
      admin.from('profiles').select('id').ilike('email', normalizedEmail).neq('id', user.id).limit(1).maybeSingle(),
    ])

    if (existingCpf) {
      return NextResponse.json({ error: 'Este CPF já está vinculado a uma conta cadastrada no Prosperis.' }, { status: 400 })
    }
    if (existingCnpj) {
      return NextResponse.json({ error: 'Este CNPJ já está vinculado a uma loja cadastrada no Prosperis.' }, { status: 400 })
    }
    if (existingEmail) {
      return NextResponse.json({ error: 'Este e-mail já possui cadastro no Prosperis.' }, { status: 400 })
    }

    // 4. Verifica histórico permanente de teste grátis (anti-fraude caso conta antiga tenha sido excluída)
    const { data: priorTrial } = await admin
      .from('trial_history')
      .select('id')
      .or(`cpf_cnpj.eq.${cleanCpf},cpf_cnpj.eq.${cleanCnpj},email.ilike.${normalizedEmail}`)
      .limit(1)
      .maybeSingle()

    const eligibleForTrial = !priorTrial

    // 5. Resolve o plano escolhido pelo cliente (Basic, Pro ou Avançado)
    const { data: allPlans } = await admin.from('plans').select('*').eq('is_active', true)
    const requestedPlanName = String(plan_name || 'Pro').trim()
    const matchedPlan = (allPlans || []).find(
      (p: any) => String(p.name || '').toLowerCase() === requestedPlanName.toLowerCase()
    ) || (allPlans || [])[0]

    const resolvedPlanName = matchedPlan?.name || (['Basic', 'Pro', 'Avançado'].includes(requestedPlanName) ? requestedPlanName : 'Pro')
    const defaultPrices: Record<string, number> = { Basic: 49.9, Pro: 59.9, Avançado: 69.9 }
    const monthlyPrice = Number(matchedPlan?.price_monthly || defaultPrices[resolvedPlanName] || 59.9)

    const nowIso = new Date().toISOString()
    const trialEndsAtIso = eligibleForTrial
      ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      : null

    const { data: newStore, error: storeErr } = await admin
      .from('stores')
      .insert([
        {
          user_id: user.id,
          name: String(store_name).trim(),
          cnpj: cleanCnpj,
          cpf_cnpj: cleanCnpj,
          owner_name: String(full_name).trim(),
          whatsapp: cleanPhone,
          phone_whatsapp: cleanPhone,
          zip_code: String(zip_code || '').trim(),
          street: String(street || '').trim(),
          street_number: String(street_number || '').trim(),
          neighborhood: String(neighborhood || '').trim(),
          city: String(city).trim(),
          state_uf: String(state_uf || '').trim().toUpperCase(),
          onboarding_completed: true,
          plan_name: resolvedPlanName,
          subscription_status: eligibleForTrial ? 'trialing' : 'pending_payment',
          trial_ends_at: trialEndsAtIso,
          due_day: 1,
        },
      ])
      .select()
      .single()

    if (storeErr || !newStore) {
      const msg =
        storeErr?.message?.includes('cnpj') || storeErr?.message?.includes('cpf_cnpj')
          ? 'Este CNPJ já está cadastrado no sistema.'
          : storeErr?.message || 'Erro ao cadastrar estabelecimento.'
      return NextResponse.json({ error: msg }, { status: 400 })
    }

    const resolvedName = String(full_name).trim()

    await admin.from('profiles').upsert([
      {
        id: user.id,
        store_id: newStore.id,
        full_name: resolvedName,
        email: normalizedEmail,
        cpf: cleanCpf,
        phone: cleanPhone,
        role: 'admin',
        status: 'active',
        last_seen_at: nowIso,
      },
    ])

    // Registra permanentemente no histórico de trials para impedir segundo teste gratuito
    if (eligibleForTrial && trialEndsAtIso) {
      const trialRows = [
        {
          cpf_cnpj: cleanCnpj,
          email: normalizedEmail,
          first_store_id: newStore.id,
          trial_started_at: nowIso,
          trial_ended_at: trialEndsAtIso,
        },
      ]
      if (cleanCpf && cleanCpf !== cleanCnpj) {
        trialRows.push({
          cpf_cnpj: cleanCpf,
          email: normalizedEmail,
          first_store_id: newStore.id,
          trial_started_at: nowIso,
          trial_ended_at: trialEndsAtIso,
        })
      }
      await admin.from('trial_history').insert(trialRows)
    }

    const { data: createdSub } = await admin
      .from('subscriptions')
      .insert([
        {
          store_id: newStore.id,
          plan_id: matchedPlan?.id || null,
          plan_name: resolvedPlanName,
          amount: monthlyPrice,
          status: 'active',
          payment_method: 'Pix',
        },
      ])
      .select()
      .single()

    // Gera o cronograma do ano: 7 dias grátis + cobrança proporcional do mês corrente + mensalidades antecipadas
    const createdParts = getBrazilDateParts(nowIso)
    const schedule = buildYearScheduleForUser({
      createdAtIso: nowIso,
      targetYear: createdParts.year,
      monthlyPrice,
      dueDay: 1,
      hasTrial: eligibleForTrial,
    })

    if (schedule.items.length > 0) {
      await admin.from('payment_transactions').insert(
        schedule.items.map((item) => ({
          store_id: newStore.id,
          subscription_id: createdSub?.id || null,
          reference_month: item.reference_month,
          due_date: item.due_date,
          plan_name: resolvedPlanName,
          amount: item.amount,
          status: item.status,
          payment_method: 'Pix',
          paid_at: null,
          notes: item.notes,
        }))
      )
    }

    await admin.from('usage_logs').insert([
      {
        store_id: newStore.id,
        user_id: user.id,
        action_type: 'account_created',
        details: `Cadastro concluído para ${newStore.name} (Plano ${resolvedPlanName} | ${
          eligibleForTrial ? '7 dias grátis ativados' : 'Sem novo teste grátis'
        })`,
      },
    ])

    return NextResponse.json({
      store: newStore,
      eligibleForTrial,
      trialEndsAt: trialEndsAtIso,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
