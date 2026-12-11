'use client'

import { useEffect, useState } from 'react'

export default function AdminOverviewPage() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')

  const loadOverview = async () => {
    setLoading(true)
    setErrorMsg('')
    try {
      const pass = typeof window !== 'undefined' ? sessionStorage.getItem('prosperis_admin_pass') || '' : ''
      const res = await fetch(`/api/admin/overview?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'x-admin-password': pass },
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrorMsg(json.error || `Falha ao carregar painel (HTTP ${res.status})`)
        setData(null)
      } else {
        setData(json)
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro de conexão com o servidor.')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadOverview()
  }, [])

  if (loading) {
    return <div className="p-8 text-center text-xs text-gray-500">A carregar visão geral do sistema...</div>
  }

  if (errorMsg) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-6 text-center space-y-3">
        <p className="text-xs font-bold text-red-700">{errorMsg}</p>
        <button
          type="button"
          onClick={() => {
            sessionStorage.removeItem('prosperis_admin_pass')
            window.location.reload()
          }}
          className="bg-blue-950 text-white font-semibold py-2 px-4 rounded-xl text-xs cursor-pointer"
        >
          Refazer Login Admin
        </button>
      </div>
    )
  }

  const kpis = data?.kpis || {}
  const recentUsers = Array.isArray(data?.recentUsers) ? data.recentUsers : []
  const recentPayments = Array.isArray(data?.recentPayments) ? data.recentPayments : []

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Usuários / Lojas</p>
          <p className="text-3xl font-extrabold text-emerald-900 mt-2">{Number(kpis.totalUsers || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">{Number(kpis.totalStores || 0)} estabelecimentos vinculados</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">MRR (Receita Mensal)</p>
          <p className="text-3xl font-extrabold text-emerald-700 mt-2">
            R$ {Number(kpis.mrr || 0).toFixed(2)}
          </p>
          <p className="text-xs text-emerald-600 mt-1">{Number(kpis.activeSubscriptions || 0)} assinaturas ativas</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Pendências Financeiras</p>
          <p className="text-3xl font-extrabold text-amber-600 mt-2">{Number(kpis.pastDueCount || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">Assinaturas pendentes ou vencidas</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase text-gray-400">Volume Processado</p>
          <p className="text-3xl font-extrabold text-blue-900 mt-2">{Number(kpis.totalProducts || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">
            SKUs • {Number(kpis.totalSales || 0)} vendas • {Number(kpis.totalSimulations || 0)} simulações
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-base font-bold text-gray-900">Lojistas e Usuários Recentes</h2>
          <a href="/admin/users" className="text-xs font-semibold text-emerald-700 hover:underline">
            Ver todos os usuários
          </a>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-gray-600">
            <thead className="bg-gray-100 text-gray-700 uppercase">
              <tr>
                <th className="p-3">Usuário</th>
                <th className="p-3">Estabelecimento</th>
                <th className="p-3">Plano</th>
                <th className="p-3">Status</th>
                <th className="p-3">Acessos Diretos por Área</th>
              </tr>
            </thead>
            <tbody>
              {recentUsers.map((u: any) => (
                <tr key={u.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="p-3">
                    <div className="font-bold text-gray-900">{u.full_name}</div>
                    <div className="text-gray-500">{u.email}</div>
                  </td>
                  <td className="p-3 font-medium text-gray-800">{u.store?.name || 'Sem loja'}</td>
                  <td className="p-3 font-semibold text-blue-900">{u.subscription?.plan_name || 'Starter'}</td>
                  <td className="p-3">
                    <span
                      className={`px-2.5 py-1 rounded-full font-semibold ${
                        u.status === 'blocked'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {u.status === 'blocked' ? 'Bloqueado' : 'Ativo'}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`/admin/users/${u.id}/financeiro`}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold"
                      >
                        Financeiro
                      </a>
                      <a
                        href={`/admin/users/${u.id}/tecnica`}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 hover:bg-blue-100 font-semibold"
                      >
                        Técnica
                      </a>
                      <a
                        href={`/admin/users/${u.id}/monitoramento`}
                        className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-800 hover:bg-gray-200 font-semibold"
                      >
                        Monitoramento
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-base font-bold text-gray-900">Últimas Movimentações Financeiras</h2>
          <a href="/admin/planos" className="text-xs font-semibold text-blue-900 hover:underline">
            Abrir painel de planos e pagamentos
          </a>
        </div>

        {recentPayments.length === 0 ? (
          <p className="text-xs text-gray-500 py-4">Nenhuma transação registada até o momento.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="bg-gray-100 text-gray-700 uppercase">
                <tr>
                  <th className="p-3">Data</th>
                  <th className="p-3">Plano</th>
                  <th className="p-3">Método</th>
                  <th className="p-3">Valor</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {recentPayments.map((tx: any) => (
                  <tr key={tx.id} className="border-b border-gray-100">
                    <td className="p-3">
                      {tx.paid_at || tx.created_at ? new Date(tx.paid_at || tx.created_at).toLocaleDateString() : '-'}
                    </td>
                    <td className="p-3 font-semibold text-gray-800">{tx.plan_name}</td>
                    <td className="p-3">{tx.payment_method}</td>
                    <td className="p-3 font-bold text-emerald-800">R$ {Number(tx.amount || 0).toFixed(2)}</td>
                    <td className="p-3">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                        {tx.status === 'paid' ? 'Pago' : tx.status}
                      </span>
                    </td>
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
