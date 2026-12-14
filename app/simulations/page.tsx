'use client'

import { ProsperisLogo } from '../../components/ProsperisLogo'

import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useRealtimeQuota } from '../../lib/useRealtimeQuota'

export default function SimulationsPage() {
  const [token, setToken] = useState<string>('')
  const [store, setStore] = useState<any>(null)
  const [simulations, setSimulations] = useState<any[]>([])
  const [planInfo, setPlanInfo] = useState<any>(null)
  const [usageInfo, setUsageInfo] = useState<any>(null)
  const [isBlocked, setIsBlocked] = useState(false)
  const [loading, setLoading] = useState(true)

  const [title, setTitle] = useState('')
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const liveQuota = useRealtimeQuota(token || null, store?.id || null)

  useEffect(() => {
    const fetchSimulations = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.user) {
        window.location.href = '/'
        return
      }
      setToken(session.access_token)

      const accRes = await fetch(`/api/account?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })

      if (accRes.ok) {
        const accJson = await accRes.json()
        if (accJson.access?.isBlocked) {
          setIsBlocked(true)
          setLoading(false)
          return
        }
        setPlanInfo(accJson.plan)
        setUsageInfo(accJson.usage)
        if (accJson.store) {
          setStore(accJson.store)
          const { data: simData } = await supabase
            .from('inventory_simulations')
            .select('*')
            .eq('store_id', accJson.store.id)
            .order('created_at', { ascending: false })

          if (simData) setSimulations(simData)
        }
      }
      setLoading(false)
    }

    fetchSimulations()
  }, [])

  const activePlan = liveQuota.plan || planInfo
  const activeUsage = liveQuota.usage || usageInfo

  const isUnlimitedSims = Boolean(activePlan?.isUnlimitedSimulations)
  const maxSims = Number(activePlan?.max_simulations || 4)
  const monthSimsUsed = Number(activeUsage?.simulations_month ?? simulations.length)
  const limitReached = !isUnlimitedSims && monthSimsUsed >= maxSims

  const handleCreateSimulation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!store || !title) return
    if (limitReached) {
      alert(
        `Você atingiu o limite mensal de ${maxSims} simulações do plano ${activePlan?.name || 'Basic'}. Aumente seu plano para liberar mais simulações.`
      )
      return
    }
    setCreating(true)

    const res = await fetch('/api/simulations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ title, period_days: 15 }),
    })
    const jsonRes = await res.json().catch(() => ({}))
    const data = jsonRes.simulation
    const error = !res.ok ? { message: jsonRes.error || 'Erro ao criar simulação' } : null

    if (error) {
      alert(`Erro ao criar simulação: ${error.message}`)
    } else if (data) {
      setSimulations([data, ...simulations])
      setTitle('')
      await fetch('/api/usage/log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          store_id: store.id,
          action_type: 'create_simulation',
          details: `Nova simulação quinzenal criada: ${data.title}`,
        }),
      })
      window.dispatchEvent(new Event('prosperis:quota-updated'))
    }
    setCreating(false)
  }

  const handleDeleteSimulation = async (sim: any) => {
    if (!store) return
    if (
      !confirm(
        `Deseja excluir a simulação "${sim.title}" do histórico?\n\nObservação: a cota mensal do seu plano já utilizada nesta simulação não é estornada.`
      )
    )
      return

    setDeletingId(sim.id)
    try {
      const { data: prods } = await supabase
        .from('products')
        .select('id')
        .eq('store_id', store.id)
        .eq('simulation_id', sim.id)

      const prodIds = (prods || []).map((p: any) => p.id)
      if (prodIds.length > 0) {
        await supabase.from('sales_history').delete().in('product_id', prodIds)
        await supabase.from('products').delete().in('id', prodIds)
      }

      await supabase.from('inventory_simulations').delete().eq('id', sim.id)
      setSimulations((prev) => prev.filter((s) => s.id !== sim.id))

      await fetch('/api/usage/log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          store_id: store.id,
          action_type: 'delete_simulation',
          details: `Simulação excluída do histórico: ${sim.title}`,
        }),
      })
      window.dispatchEvent(new Event('prosperis:quota-updated'))
    } finally {
      setDeletingId(null)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] flex justify-center items-center text-emerald-900 font-semibold text-sm">
        A carregar simulações...
      </main>
    )
  }

  if (isBlocked) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] flex flex-col justify-center items-center p-6">
        <div className="bg-white rounded-2xl border border-red-200 p-8 max-w-md text-center shadow-sm">
          <h1 className="text-lg font-extrabold text-red-700 mb-2">Acesso Suspenso por Pendência Financeira</h1>
          <p className="text-xs text-gray-600 mb-6">
            Regularize sua mensalidade vencida no painel inicial para liberar novas análises.
          </p>
          <a href="/" className="bg-emerald-700 text-white font-semibold py-2.5 px-5 rounded-xl text-xs">
            Ir para Pagamento Pix
          </a>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#F8F9FA] p-8 text-[#1A1A1A]">
      <div className="max-w-5xl mx-auto">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <h1 className="text-xl font-extrabold text-emerald-900">Histórico de Simulações e Análises</h1>
            <p className="text-xs text-gray-500 mt-1">
              Utilização mensal do plano <strong className="text-gray-800">{activePlan?.name || 'Basic'}</strong>:{' '}
              <span className="font-bold text-gray-800">
                {isUnlimitedSims
                  ? `${monthSimsUsed} realizadas (Ilimitado)`
                  : `${monthSimsUsed} / ${maxSims} simulações usadas (${Math.max(0, maxSims - monthSimsUsed)} disponíveis)`}
              </span>
            </p>
          </div>
          <a
            href="/"
            className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs transition-all"
          >
            Voltar ao Dashboard
          </a>
        </header>

        <div className="bg-white rounded-2xl shadow-sm p-8 border border-gray-100 mb-8">
          <h3 className="text-base font-bold text-gray-800 mb-4">Iniciar Nova Análise</h3>
          {limitReached && (
            <div className="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="font-semibold">
                Limite mensal de {maxSims} simulações atingido no plano <strong>{activePlan?.name || 'Basic'}</strong>. Aumente o seu plano para continuar criando novas análises.
              </span>
              <a
                href="/account"
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-2 px-4 rounded-xl text-xs shrink-0 text-center"
              >
                Aumentar Plano
              </a>
            </div>
          )}
          <form onSubmit={handleCreateSimulation} className="flex flex-col sm:flex-row gap-4 items-center">
            <input
              type="text"
              required
              disabled={limitReached}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Análise Quinzenal - 1ª Quinzena Dezembro"
              className="flex-1 w-full px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none disabled:bg-gray-100"
            />
            <button
              type="submit"
              disabled={creating || limitReached}
              className="w-full sm:w-auto bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-6 rounded-xl text-sm transition-all shadow-md cursor-pointer disabled:opacity-50"
            >
              {creating ? 'A criar...' : 'Criar Nova Simulação'}
            </button>
          </form>
        </div>

        <div className="bg-white rounded-2xl shadow-sm p-8 border border-gray-100">
          <h3 className="text-base font-bold text-gray-800 mb-4">Simulações Guardadas</h3>
          {simulations.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-sm text-gray-500">Ainda não existem simulações guardadas nesta lista.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {simulations.map((sim) => (
                <div
                  key={sim.id}
                  className="p-5 rounded-xl border border-gray-200 bg-gray-50 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3"
                >
                  <div>
                    <h4 className="font-bold text-emerald-900 text-sm">{sim.title}</h4>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Criado em: {new Date(sim.created_at).toLocaleDateString('pt-BR')} • Período: {sim.period_days} dias
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={`/import?sim_id=${sim.id}`}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-4 rounded-xl text-xs shadow-sm transition-all"
                    >
                      Importar Planilhas
                    </a>
                    <button
                      type="button"
                      disabled={deletingId === sim.id}
                      onClick={() => handleDeleteSimulation(sim)}
                      className="bg-red-50 hover:bg-red-100 text-red-700 font-semibold py-2 px-3.5 rounded-xl text-xs cursor-pointer"
                    >
                      {deletingId === sim.id ? 'Excluindo...' : 'Excluir'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
