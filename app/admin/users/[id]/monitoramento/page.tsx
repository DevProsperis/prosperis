'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '../../../../../lib/supabase'

function getBarColor(pct: number, defaultClass: string) {
  if (pct >= 100) return 'bg-red-600'
  if (pct >= 80) return 'bg-amber-500'
  return defaultClass
}

export default function UserMonitoramentoPage() {
  const params = useParams()
  const userId = params.id as string
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [resetting, setResetting] = useState(false)

  const handleResetUsage = async () => {
    if (!data?.store?.id) return
    if (!confirm("Zerar o consumo mensal de simulações e perguntas da IA desta loja para reiniciar testes?")) return
    setResetting(true)
    try {
      const adminPass = sessionStorage.getItem("prosperis_admin_pass") || ""
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPass,
        },
        body: JSON.stringify({ action: "reset_monthly_usage", store_id: data.store.id }),
      })
      if (res.ok) {
        await load()
        alert("Consumo mensal zerado com sucesso!")
      }
    } finally {
      setResetting(false)
    }
  }

  const load = useCallback(async () => {
    const adminPass = sessionStorage.getItem('prosperis_admin_pass') || ''
    const res = await fetch(`/api/admin/users/${userId}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'x-admin-password': adminPass },
    })
    if (res.ok) setData(await res.json())
    setLoading(false)
  }, [userId])

  useEffect(() => {
    load()
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, 8000)

    const storeId = data?.store?.id
    let channel: any = null
    if (storeId) {
      channel = supabase
        .channel(`admin-monitor-${storeId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'inventory_simulations', filter: `store_id=eq.${storeId}` },
          () => load()
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'assistant_messages', filter: `store_id=eq.${storeId}` },
          () => load()
        )
        .subscribe()
    }

    return () => {
      window.removeEventListener('focus', onFocus)
      clearInterval(interval)
      if (channel) supabase.removeChannel(channel)
    }
  }, [load, data?.store?.id])

  if (loading) return <div className="p-8 text-center text-xs text-gray-500">A carregar telemetria de uso...</div>

  const usage = data?.usage || {
    simulations: 0,
    simulations_month: 0,
    ai_queries_month: 0,
    ai_queries_total: 0,
  }
  const rules = data?.planRules || {
    name: 'Basic',
    max_products: 150,
    max_simulations: 4,
    max_ai_queries: 30,
    isUnlimitedProducts: false,
    isUnlimitedSimulations: false,
    isUnlimitedAi: false,
  }

  const simUsed = Number(usage.simulations_month || 0)
  const simMax = Number(rules.max_simulations || 4)
  const simAvail = Math.max(0, simMax - simUsed)
  const simPct = rules.isUnlimitedSimulations ? 0 : Math.min(100, Math.round((simUsed / simMax) * 100))

  const aiUsed = Number(usage.ai_queries_month || 0)
  const aiMax = Number(rules.max_ai_queries || 30)
  const aiAvail = Math.max(0, aiMax - aiUsed)
  const aiPct = rules.isUnlimitedAi ? 0 : Math.min(100, Math.round((aiUsed / aiMax) * 100))

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Plano Ativo</p>
          <p className="text-2xl font-extrabold text-emerald-900 mt-2">{rules.name}</p>
          <p className="text-xs text-gray-500 mt-1">
            {rules.isUnlimitedProducts
              ? 'Produtos ilimitados/simulação'
              : `Até ${rules.max_products} produtos/simulação`}
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Simulações (Mês Atual)</p>
          <p className="text-3xl font-extrabold text-emerald-700 mt-2">
            {simUsed}
            <span className="text-sm font-semibold text-gray-400">
              {rules.isUnlimitedSimulations ? ' / Ilimitado' : ` / ${simMax}`}
            </span>
          </p>
          <p className="text-xs font-semibold text-emerald-800 mt-1">
            {rules.isUnlimitedSimulations ? 'Saldo ilimitado' : `${simAvail} disponíveis neste mês`}
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Consultas Assistente IA (Mês)</p>
          <p className="text-3xl font-extrabold text-blue-900 mt-2">
            {aiUsed}
            <span className="text-sm font-semibold text-gray-400">
              {rules.isUnlimitedAi ? ' / Ilimitado' : ` / ${aiMax}`}
            </span>
          </p>
          <p className="text-xs font-semibold text-blue-900 mt-1">
            {rules.isUnlimitedAi ? 'Saldo ilimitado' : `${aiAvail} disponíveis neste mês`}
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Último Acesso</p>
          <p className="text-base font-extrabold text-gray-900 mt-3">
            {data?.user?.last_sign_in_at
              ? new Date(data.user.last_sign_in_at).toLocaleString('pt-BR')
              : 'Nunca acessou'}
          </p>
          <p className="text-xs text-gray-500 mt-1">Autenticação Supabase</p>
        </div>
      </div>

      {/* Mostradores Visuais em Tempo Real */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <h2 className="text-base font-bold text-gray-900">Mostrador de Consumo Mensal em Tempo Real</h2>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Atualizado automaticamente conforme o cliente gera simulações ou consulta o Assistente IA.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start">
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              Plano {rules.name}
            </span>
            <button
              type="button"
              disabled={resetting}
              onClick={handleResetUsage}
              className="text-[11px] font-bold px-3 py-1 rounded-full bg-gray-100 hover:bg-red-50 text-gray-700 hover:text-red-700 border border-gray-200 cursor-pointer transition-colors"
            >
              {resetting ? "Zerando..." : "Zerar Consumo do Mês"}
            </button>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs font-semibold mb-1.5">
            <span className="text-gray-700">Simulações no Mês</span>
            <span className="font-bold text-gray-900">
              {rules.isUnlimitedSimulations
                ? `${simUsed} utilizadas • Disponível: Ilimitado`
                : `${simUsed} utilizadas • ${simAvail} disponíveis (${simPct}%)`}
            </span>
          </div>
          <div className="w-full bg-gray-100 h-3 rounded-full overflow-hidden">
            <div
              className={`${rules.isUnlimitedSimulations ? 'bg-emerald-500' : getBarColor(simPct, 'bg-emerald-600')} h-full rounded-full transition-all duration-300`}
              style={{ width: rules.isUnlimitedSimulations ? '100%' : `${simPct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs font-semibold mb-1.5">
            <span className="text-gray-700">Consultas no Assistente IA (Mês)</span>
            <span className="font-bold text-gray-900">
              {rules.isUnlimitedAi
                ? `${aiUsed} utilizadas • Disponível: Ilimitado`
                : `${aiUsed} utilizadas • ${aiAvail} disponíveis (${aiPct}%)`}
            </span>
          </div>
          <div className="w-full bg-gray-100 h-3 rounded-full overflow-hidden">
            <div
              className={`${rules.isUnlimitedAi ? 'bg-blue-700' : getBarColor(aiPct, 'bg-blue-800')} h-full rounded-full transition-all duration-300`}
              style={{ width: rules.isUnlimitedAi ? '100%' : `${aiPct}%` }}
            />
          </div>
        </div>

        <div className="pt-2 border-t border-gray-100 flex flex-wrap justify-between items-center text-xs text-gray-600 gap-2">
          <span>Capacidade por simulação:</span>
          <span className="font-bold text-gray-900">
            {rules.isUnlimitedProducts ? 'Produtos ilimitados por simulação' : `Até ${rules.max_products} produtos por simulação`}
          </span>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h3 className="text-base font-bold text-gray-900 mb-4">Histórico de Atividades e Auditoria</h3>
        {(data?.logs || []).length === 0 ? (
          <p className="text-xs text-gray-500 py-4">
            Nenhum evento específico registrado em log. Os contadores acima refletem os dados ativos no banco.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="bg-gray-100 text-gray-700 uppercase">
                <tr>
                  <th className="p-3">Data / Hora</th>
                  <th className="p-3">Evento</th>
                  <th className="p-3">Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {data.logs.map((l: any) => (
                  <tr key={l.id} className="border-b border-gray-100">
                    <td className="p-3">{new Date(l.created_at).toLocaleString('pt-BR')}</td>
                    <td className="p-3 font-bold text-gray-800">{l.action_type}</td>
                    <td className="p-3">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
