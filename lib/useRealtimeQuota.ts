'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export interface RealtimeQuotaState {
  plan: any | null
  usage: {
    simulations: number
    simulations_month: number
    ai_queries_month: number
  } | null
  loading: boolean
  refresh: () => Promise<void>
}

export function useRealtimeQuota(token: string | null, storeId?: string | null): RealtimeQuotaState {
  const [plan, setPlan] = useState<any | null>(null)
  const [usage, setUsage] = useState<any | null>(null)
  const [loading, setLoading] = useState<boolean>(true)

  const refresh = useCallback(async () => {
    if (!token) return
    try {
      const res = await fetch(`/api/account?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        const json = await res.json()
        if (json.plan) setPlan(json.plan)
        if (json.usage) setUsage(json.usage)
      }
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (!token) return
    refresh()

    // Atualiza ao voltar para a aba do navegador
    const onFocus = () => refresh()
    // Atualiza imediatamente quando o Assistente IA ou Importação dispararem evento interno
    const onQuotaEvent = () => refresh()

    window.addEventListener('focus', onFocus)
    window.addEventListener('prosperis:quota-updated', onQuotaEvent)

    // Escuta em tempo real via Supabase Realtime nas tabelas de simulações e mensagens da IA
    let channel: any = null
    if (storeId) {
      channel = supabase
        .channel(`quota-live-${storeId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'inventory_simulations', filter: `store_id=eq.${storeId}` },
          () => refresh()
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'assistant_messages', filter: `store_id=eq.${storeId}` },
          () => refresh()
        )
        .subscribe()
    }

    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('prosperis:quota-updated', onQuotaEvent)
      if (channel) supabase.removeChannel(channel)
    }
  }, [token, storeId, refresh])

  return { plan, usage, loading, refresh }
}
