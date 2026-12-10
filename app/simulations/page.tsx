'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

export default function SimulationsPage() {
  const [store, setStore] = useState<any>(null)
  const [simulations, setSimulations] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [title, setTitle] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const fetchSimulations = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user) {
        const { data: storeData } = await supabase
          .from('stores')
          .select('*')
          .eq('user_id', session.user.id)
          .single()

        if (storeData) {
          setStore(storeData)
          const { data: simData } = await supabase
            .from('inventory_simulations')
            .select('*')
            .eq('store_id', storeData.id)
            .order('created_at', { ascending: false })

          if (simData) setSimulations(simData)
        }
      }
      setLoading(false)
    }
    fetchSimulations()
  }, [])

  const handleCreateSimulation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!store || !title) return
    setCreating(true)

    const { data, error } = await supabase
      .from('inventory_simulations')
      .insert([{ store_id: store.id, title, period_days: 15 }])
      .select()
      .single()

    if (error) {
      alert(`Erro ao criar simulação: ${error.message}`)
    } else if (data) {
      setSimulations([data, ...simulations])
      setTitle('')
    }
    setCreating(false)
  }

  if (loading) {
    return <main className="min-h-screen flex justify-center items-center text-emerald-900 font-semibold">A carregar simulações...</main>
  }

  return (
    <main className="min-h-screen p-8">
      <div className="max-w-5xl mx-auto">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex justify-between items-center mb-8">
          <div>
            <h1 className="text-xl font-extrabold text-emerald-900">Histórico de Simulações Quinzenais (15d)</h1>
            <p className="text-xs text-gray-500 mt-1">Cada simulação isola estoque e vendas de um período específico.</p>
          </div>
          <a href="/" className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs">
            Voltar ao Dashboard
          </a>
        </header>

        <div className="bg-white rounded-2xl shadow-sm p-8 border border-gray-100 mb-8">
          <h3 className="text-base font-bold text-gray-800 mb-4">Iniciar Nova Análise Quinzenal</h3>
          <form onSubmit={handleCreateSimulation} className="flex gap-4 items-center">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: 2ª Quinzena Outubro"
              className="flex-1 px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-6 rounded-xl text-sm shadow-md cursor-pointer disabled:opacity-50"
            >
              {creating ? 'A criar...' : 'Criar Simulação'}
            </button>
          </form>
        </div>

        <div className="bg-white rounded-2xl shadow-sm p-8 border border-gray-100">
          <h3 className="text-base font-bold text-gray-800 mb-4">Simulações Guardadas</h3>
          {simulations.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-10">Nenhuma simulação criada ainda.</p>
          ) : (
            <div className="space-y-4">
              {simulations.map((sim) => (
                <div key={sim.id} className="p-5 rounded-xl border border-gray-200 bg-gray-50 flex justify-between items-center">
                  <div>
                    <h4 className="font-bold text-emerald-900 text-sm">{sim.title}</h4>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Criado em: {new Date(sim.created_at).toLocaleDateString()} • Período: {sim.period_days} dias
                    </p>
                  </div>
                  <a
                    href={`/import?sim_id=${sim.id}`}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-4 rounded-xl text-xs shadow-sm"
                  >
                    Importar Planilhas
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
