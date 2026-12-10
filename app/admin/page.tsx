'use client'

import { useEffect, useState } from 'react'

export default function AdminOverviewPage() {
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState<string>('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      const adminPass = sessionStorage.getItem('prosperis_admin_pass') || ''
      const res = await fetch('/api/admin/overview', {
        headers: { 'x-admin-password': adminPass },
      })
      const json = await res.json()
      if (!res.ok) setError(json.error || 'Erro ao carregar dados.')
      else setData(json)
      setLoading(false)
    }
    load()
  }, [])

  if (loading) {
    return <div className="py-16 text-center text-sm text-emerald-900 font-semibold">A carregar visão geral...</div>
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-800 p-6 rounded-2xl text-sm">
        <p className="font-bold mb-1">Erro de Configuração</p>
        <p>{error}</p>
      </div>
    )
  }

  const { kpis, users, recentPayments } = data

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Visão Geral da Plataforma</h1>
          <p className="text-xs text-gray-500 mt-1">
            Acompanhamento consolidado de lojistas, receita recorrente e volume de processamento.
          </p>
        </div>
        <div className="flex gap-3">
          <a
            href="/admin/users"
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2.5 px-4 rounded-xl text-xs shadow-sm"
          >
            Gerenciar Usuários
          </a>
          <a
            href="/admin/planos"
            className="bg-blue-900 hover:bg-blue-950 text-white font-semibold py-2.5 px-4 rounded-xl text-xs shadow-sm"
          >
            Gerenciar Planos e Pagamentos
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Usuários / Lojas</p>
          <p className="text-3xl font-extrabold text-emerald-900 mt-2">{kpis.totalUsers}</p>
          <p className="text-xs text-gray-500 mt-1">{kpis.totalStores} estabelecimentos vinculados</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-400">MRR (Receita Mensal)</p>
          <p className="text-3xl font-extrabold text-emerald-700 mt-2">
            R$ {Number(kpis.mrr).toFixed(2)}
          </p>
          <p className="text-xs text-emerald-600 mt-1">{kpis.activeSubscriptions} assinaturas ativas</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Pendências Financeiras</p>
          <p className="text-3xl font-extrabold text-amber-600 mt-2">{kpis.overdueSubscriptions}</p>
          <p className="text-xs text-gray-500 mt-1">Assinaturas pendentes ou vencidas</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Volume Processado</p>
          <p className="text-3xl font-extrabold text-blue-900 mt-2">{kpis.productsCount}</p>
          <p className="text-xs text-gray-500 mt-1">
            SKUs • {kpis.salesCount} vendas • {kpis.simulationsCount} simulações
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
              {users.slice(0, 8).map((u: any) => (
                <tr key={u.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="p-3">
                    <div className="font-bold text-gray-900">{u.full_name}</div>
                    <div className="text-gray-500">{u.email}</div>
                  </td>
                  <td className="p-3">{u.store?.name || 'Sem loja configurada'}</td>
                  <td className="p-3 font-semibold text-blue-900">{u.subscription?.plan_name || 'Starter'}</td>
                  <td className="p-3">
                    <span
                      className={`px-2.5 py-1 rounded-full font-semibold ${
                        u.banned_until
                          ? 'bg-red-50 text-red-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {u.banned_until ? 'Bloqueado' : 'Ativo'}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex gap-2">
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
          <a href="/admin/planos" className="text-xs font-semibold text-blue-800 hover:underline">
            Abrir painel de planos e pagamentos
          </a>
        </div>
        {recentPayments.length === 0 ? (
          <p className="text-xs text-gray-500 py-4">Nenhum pagamento registrado até o momento.</p>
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
                    <td className="p-3">{new Date(tx.paid_at || tx.created_at).toLocaleDateString()}</td>
                    <td className="p-3 font-semibold">{tx.plan_name}</td>
                    <td className="p-3">{tx.payment_method}</td>
                    <td className="p-3 font-bold text-emerald-800">R$ {Number(tx.amount).toFixed(2)}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                        Pago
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
