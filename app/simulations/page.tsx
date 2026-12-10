'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

export default function SimulationsPage() {
  const [accessToken, setAccessToken] = useState<string>('')
  const [simulations, setSimulations] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [title, setTitle] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const fetchSimulations = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) {
        window.location.href = '/'
        return
      }

      setAccessToken(session.access_token)

      const res = await fetch(`/api/simulations?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })

      const json = await res.json()
      if (res.ok) {
        setSimulations(json.simulations || [])
      } else {
        alert(`Erro ao carregar simulações: ${json.error}`)
      }
      setLoading(false)
    }

    fetchSimulations()
  }, [])

  const handleCreateSimulation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setCreating(true)

    try {
      const res = await fetch('/api/simulations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ title: title.trim(), period_days: 15 }),
      })

      const json = await res.json()
      if (!res.ok) {
        alert(`Erro ao criar simulação: ${json.error}`)
      } else if (json.simulation) {
        setSimulations((prev) => [json.simulation, ...prev])
        setTitle('')
      }
    } catch (err: any) {
      alert(`Falha de conexão: ${err.message}`)
    } finally {
      setCreating(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] flex justify-center items-center text-emerald-900 font-semibold">
        A carregar simulações...
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#F8F9FA] p-8 text-[#1A1A1A]">
      <div className="max-w-5xl mx-auto">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex justify-between items-center mb-8">
          <div>
            <h1 className="text-xl font-extrabold text-emerald-900">Histórico de Simulações Quinzenais (15d)</h1>
            <p className="text-xs text-gray-500 mt-1">
              Cada simulação isola estoque e vendas de um período específico.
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
          <h3 className="text-base font-bold text-gray-800 mb-4">Iniciar Nova Análise Quinzenal</h3>
          <form onSubmit={handleCreateSimulation} className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-center">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Início de Dezembro"
              className="flex-1 px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-6 rounded-xl text-sm transition-all shadow-md cursor-pointer disabled:opacity-50"
            >
              {creating ? 'A criar...' : 'Criar Simulação'}
            </button>
          </form>
        </div>

        <div className="bg-white rounded-2xl shadow-sm p-8 border border-gray-100">
          <h3 className="text-base font-bold text-gray-800 mb-4">Simulações Guardadas</h3>
          {simulations.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-sm text-gray-500">Nenhuma simulação criada ainda.</p>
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
                      Criado em: {new Date(sim.created_at).toLocaleDateString()} • Período: {sim.period_days} dias
                    </p>
                  </div>
                  <a
                    href={`/import?sim_id=${sim.id}`}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-4 rounded-xl text-xs shadow-sm transition-all"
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
