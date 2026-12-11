'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'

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

  useEffect(() => {
    const load = async () => {
      const adminPass = sessionStorage.getItem('prosperis_admin_pass') || ''
      const res = await fetch(`/api/admin/users/${userId}?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'x-admin-password': adminPass },
      })
      if (res.ok) setData(await res.json())
      setLoading(false)
    }
    load()
  }, [userId])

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

  const simPct = rules.isUnlimitedSimulations
    ? 0
    : Math.min(100, Math.round((usage.simulations_month / (rules.max_simulations || 4)) * 100))

  const aiPct = rules.isUnlimitedAi
    ? 0
    : Math.min(100, Math.round((usage.ai_queries_month / (rules.max_ai_queries || 30)) * 100))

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
            {usage.simulations_month}
            <span className="text-sm font-semibold text-gray-400">
              {rules.isUnlimitedSimulations ? ' / Ilimitado' : ` / ${rules.max_simulations}`}
            </span>
          </p>
          <p className="text-xs text-gray-500 mt-1">Histórico total: {usage.simulations} análises</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Consultas Assistente IA (Mês)</p>
          <p className="text-3xl font-extrabold text-blue-900 mt-2">
            {usage.ai_queries_month}
            <span className="text-sm font-semibold text-gray-400">
              {rules.isUnlimitedAi ? ' / Ilimitado' : ` / ${rules.max_ai_queries}`}
            </span>
          </p>
          <p className="text-xs text-gray-500 mt-1">Total acumulado: {usage.ai_queries_total} perguntas</p>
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

      {/* Mostradores Visuais de Consumo Mensal */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-gray-900">Mostrador de Consumo Mensal do Cliente</h2>
            <p className="text-xs text-gray-500">
              Os contadores mensais reiniciam automaticamente no dia 1º de cada mês. A base de produtos é limpa após cada simulação.
            </p>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 self-start">
            Plano {rules.name}
          </span>
        </div>

        <div>
          <div className="flex justify-between text-xs font-semibold mb-1.5">
            <span className="text-gray-700">Simulações Realizadas no Mês</span>
            <span className="font-bold text-gray-900">
              {rules.isUnlimitedSimulations
                ? `${usage.simulations_month} utilizadas (Ilimitado)`
                : `${usage.simulations_month} / ${rules.max_simulations} (${simPct}%)`}
            </span>
          </div>
          <div className="w-full bg-gray-100 h-3 rounded-full overflow-hidden">
            <div
              className={`${rules.isUnlimitedSimulations ? 'bg-emerald-500' : getBarColor(simPct, 'bg-emerald-600')} h-full rounded-full transition-all`}
              style={{ width: rules.isUnlimitedSimulations ? '100%' : `${simPct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs font-semibold mb-1.5">
            <span className="text-gray-700">Consultas no Assistente IA (Mês)</span>
            <span className="font-bold text-gray-900">
              {rules.isUnlimitedAi
                ? `${usage.ai_queries_month} utilizadas (Ilimitado)`
                : `${usage.ai_queries_month} / ${rules.max_ai_queries} (${aiPct}%)`}
            </span>
          </div>
          <div className="w-full bg-gray-100 h-3 rounded-full overflow-hidden">
            <div
              className={`${rules.isUnlimitedAi ? 'bg-blue-700' : getBarColor(aiPct, 'bg-blue-800')} h-full rounded-full transition-all`}
              style={{ width: rules.isUnlimitedAi ? '100%' : `${aiPct}%` }}
            />
          </div>
        </div>

        <div className="pt-2 border-t border-gray-100 flex flex-wrap justify-between items-center text-xs text-gray-600 gap-2">
          <span>Capacidade máxima por rodada de importação:</span>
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
