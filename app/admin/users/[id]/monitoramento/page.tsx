'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'

export default function UserMonitoramentoPage() {
  const params = useParams()
  const userId = params.id as string
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      const adminPass = sessionStorage.getItem('prosperis_admin_pass') || ''
      const res = await fetch(`/api/admin/users/${userId}`, {
        headers: { 'x-admin-password': adminPass },
      })
      if (res.ok) setData(await res.json())
      setLoading(false)
    }
    load()
  }, [userId])

  if (loading) return <div className="p-8 text-center text-xs text-gray-500">A carregar telemetria de uso...</div>

  const usage = data?.usage || { products: 0, sales: 0, simulations: 0 }
  const currentPlan = (data?.plans || []).find((p: any) => p.id === data?.subscription?.plan_id) || {
    max_products: 500,
    max_simulations: 24,
  }

  const productPct = Math.min(100, Math.round((usage.products / (currentPlan.max_products || 500)) * 100))
  const simPct = Math.min(100, Math.round((usage.simulations / (currentPlan.max_simulations || 24)) * 100))

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">SKUs Cadastrados</p>
          <p className="text-3xl font-extrabold text-emerald-900 mt-2">{usage.products}</p>
          <p className="text-xs text-gray-500 mt-1">Limite do plano: {currentPlan.max_products}</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Registros de Vendas</p>
          <p className="text-3xl font-extrabold text-blue-900 mt-2">{usage.sales}</p>
          <p className="text-xs text-gray-500 mt-1">Linhas históricas processadas</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Simulações (15d)</p>
          <p className="text-3xl font-extrabold text-emerald-700 mt-2">{usage.simulations}</p>
          <p className="text-xs text-gray-500 mt-1">Limite do plano: {currentPlan.max_simulations}</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Último Acesso</p>
          <p className="text-base font-extrabold text-gray-900 mt-3">
            {data?.user?.last_sign_in_at
              ? new Date(data.user.last_sign_in_at).toLocaleString()
              : 'Nunca acessou'}
          </p>
          <p className="text-xs text-gray-500 mt-1">Autenticação Supabase</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
        <h2 className="text-base font-bold text-gray-900">Consumo de Recursos do Plano</h2>

        <div>
          <div className="flex justify-between text-xs font-semibold mb-1">
            <span>Capacidade de Produtos / SKUs</span>
            <span>{usage.products} / {currentPlan.max_products} ({productPct}%)</span>
          </div>
          <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden">
            <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${productPct}%` }} />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs font-semibold mb-1">
            <span>Simulações Quinzenais Armazenadas</span>
            <span>{usage.simulations} / {currentPlan.max_simulations} ({simPct}%)</span>
          </div>
          <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden">
            <div className="bg-blue-800 h-full rounded-full" style={{ width: `${simPct}%` }} />
          </div>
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
                    <td className="p-3">{new Date(l.created_at).toLocaleString()}</td>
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
