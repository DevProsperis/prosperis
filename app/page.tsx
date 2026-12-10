'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import * as XLSX from 'xlsx'

export default function Home() {
  const [user, setUser] = useState<any>(null)
  const [store, setStore] = useState<any>(null)
  const [simulations, setSimulations] = useState<any[]>([])
  const [selectedSimId, setSelectedSimId] = useState<string>('all')
  const [inventory, setInventory] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [leadTime, setLeadTime] = useState<number>(5)

  const [email, setEmail] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [message, setMessage] = useState('')

  const [storeName, setStoreName] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [city, setCity] = useState('')
  const [savingStore, setSavingStore] = useState(false)

  useEffect(() => {
    const checkAuthAndData = async () => {
      setLoading(true)
      const { data: { session } } = await supabase.auth.getSession()

      if (session?.user) {
        setUser(session.user)
        const { data: storeData } = await supabase
          .from('stores')
          .select('*')
          .eq('user_id', session.user.id)
          .maybeSingle()

        if (storeData) {
          setStore(storeData)
          const { data: simData } = await supabase
            .from('inventory_simulations')
            .select('*')
            .eq('store_id', storeData.id)
            .order('created_at', { ascending: false })

          if (simData) setSimulations(simData)
          await fetchInventory(storeData.id, 'all', leadTime)
        }
      }
      setLoading(false)
    }
    checkAuthAndData()
  }, [])

  const fetchInventory = async (storeId: string, simId: string, currentLeadTime: number) => {
    let query = supabase
      .from('products')
      .select('*, sales_history(quantity_sold, sale_date), inventory_simulations(title)')
      .eq('store_id', storeId)

    if (simId !== 'all') query = query.eq('simulation_id', simId)
    const { data: productData } = await query

    if (productData) {
      const processed = productData.map((prod: any) => {
        const totalSold = prod.sales_history?.reduce((acc: number, curr: any) => acc + Number(curr.quantity_sold), 0) || 0
        const cmd = totalSold / 15
        const currentStock = Number(prod.current_stock) || 0
        const daysToRuputre = cmd > 0 ? currentStock / cmd : 999

        let riskStatus = 'Seguro'
        let riskBadge = 'bg-emerald-50 text-emerald-700'
        if (daysToRuputre <= currentLeadTime || daysToRuputre <= 7) {
          riskStatus = 'Crítico'
          riskBadge = 'bg-red-50 text-red-700 font-bold'
        } else if (daysToRuputre <= 15) {
          riskStatus = 'Atenção'
          riskBadge = 'bg-amber-50 text-amber-700 font-bold'
        }

        const targetStock = cmd * (30 + currentLeadTime)
        const suggestedOrder = targetStock > currentStock ? Math.ceil(targetStock - currentStock) : 0

        return {
          ...prod,
          totalSold,
          cmd: cmd.toFixed(2),
          daysToRuputre: daysToRuputre === 999 ? 'Sem Vendas' : Math.ceil(daysToRuputre),
          riskStatus,
          riskBadge,
          suggestedOrder,
          simulationTitle: prod.inventory_simulations?.title || 'Geral',
        }
      })
      setInventory(processed)
    }
  }

  const handleSimulationChange = async (simId: string) => {
    setSelectedSimId(simId)
    if (store) {
      setLoading(true)
      await fetchInventory(store.id, simId, leadTime)
      setLoading(false)
    }
  }

  const handleLeadTimeChange = async (val: number) => {
    const safeVal = val > 0 ? val : 1
    setLeadTime(safeVal)
    if (store) {
      setLoading(true)
      await fetchInventory(store.id, selectedSimId, safeVal)
      setLoading(false)
    }
  }

  const handleExportReport = () => {
    if (inventory.length === 0) return alert('Não existem dados para exportar.')
    const reportData = inventory.map((item) => ({
      Simulação: item.simulationTitle,
      SKU: item.sku,
      Produto: item.name,
      Categoria: item.category,
      'Estoque Atual': item.current_stock,
      'CMD (un/dia)': item.cmd,
      'Dias até Ruptura': item.daysToRuputre,
      'Sugestão de Compra': item.suggestedOrder,
      Status: item.riskStatus,
    }))
    const ws = XLSX.utils.json_to_sheet(reportData)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Relatorio de Compras')
    XLSX.writeFile(wb, `Relatorio_Compras_${store?.name || 'Prosperis'}.xlsx`)
  }

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthLoading(true)
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    setMessage(error ? `Erro: ${error.message}` : 'Código enviado! Verifique o seu e-mail.')
    setAuthLoading(false)
  }

  const handleGoogleLogin = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
  }

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingStore(true)
    const { data, error } = await supabase
      .from('stores')
      .insert([{ name: storeName, cnpj, city, user_id: user.id }])
      .select()
      .single()
    if (error) alert(`Erro: ${error.message}`)
    else if (data) setStore(data)
    setSavingStore(false)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setUser(null)
    setStore(null)
  }

  if (loading) {
    return <main className="min-h-screen flex justify-center items-center text-emerald-900 font-semibold">A carregar o Prosperis...</main>
  }

  if (!user) {
    return (
      <main className="min-h-screen flex flex-col justify-center items-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 border border-gray-100">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-xl bg-emerald-600 text-white font-bold text-2xl mb-3">P</div>
            <h1 className="text-3xl font-extrabold text-emerald-900">Prosperis</h1>
            <p className="text-sm text-gray-500 mt-1">Gestão preditiva inteligente para o seu negócio</p>
          </div>
          {message && <div className="mb-4 p-3 text-sm bg-emerald-50 text-emerald-800 rounded-lg text-center">{message}</div>}
          <button onClick={handleGoogleLogin} type="button" className="w-full bg-white border border-gray-300 rounded-xl py-3 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50 mb-6 cursor-pointer">
            Entrar com a Conta Google
          </button>
          <form onSubmit={handleEmailLogin} className="space-y-4">
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail profissional" className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none" />
            <button type="submit" disabled={authLoading} className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-4 rounded-xl text-sm cursor-pointer">
              {authLoading ? 'A enviar...' : 'Receber Código de Acesso'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-gray-100 flex justify-center">
            <a
              href="/admin"
              className="w-full text-center bg-blue-950 hover:bg-blue-900 text-white font-semibold py-2.5 px-4 rounded-xl text-xs transition-all"
            >
              Central Admin
            </a>
          </div>
        </div>
      </main>
    )
  }

  if (!store) {
    return (
      <main className="min-h-screen flex flex-col justify-center items-center p-6">
        <div className="max-w-lg w-full bg-white rounded-2xl shadow-xl p-8 border border-gray-100">
          <div className="flex justify-between items-center mb-6">
            <h1 className="text-2xl font-extrabold text-emerald-900">Configure o seu Estabelecimento</h1>
            <a href="/admin" className="bg-blue-950 text-white font-semibold py-2 px-3 rounded-xl text-xs">
              Central Admin
            </a>
          </div>
          <form onSubmit={handleCreateStore} className="space-y-4">
            <input type="text" required value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Nome da Loja" className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none" />
            <input type="text" required value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="CNPJ" className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none" />
            <input type="text" required value={city} onChange={(e) => setCity(e.target.value)} placeholder="Cidade / UF" className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none" />
            <button type="submit" disabled={savingStore} className="w-full bg-emerald-700 text-white font-semibold py-3 px-4 rounded-xl text-sm cursor-pointer">
              {savingStore ? 'A guardar...' : 'Avançar para o Dashboard'}
            </button>
          </form>
        </div>
      </main>
    )
  }

  const criticalCount = inventory.filter((i) => typeof i.daysToRuputre === 'number' && i.daysToRuputre <= leadTime).length

  return (
    <main className="min-h-screen p-8">
      <div className="max-w-7xl mx-auto">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white font-bold flex items-center justify-center text-sm">P</div>
              <h1 className="text-xl font-extrabold text-emerald-900">{store.name}</h1>
            </div>
            <p className="text-xs text-gray-500 mt-1">CNPJ: {store.cnpj} • {store.city}</p>
          </div>
          <div className="flex flex-wrap gap-3 items-center">
            <a
              href="/admin"
              className="bg-blue-950 hover:bg-blue-900 text-white font-semibold py-2 px-4 rounded-xl text-xs shadow-sm"
            >
              Central Admin
            </a>
            <button onClick={handleExportReport} className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2 px-4 rounded-xl text-xs cursor-pointer">
              Exportar Relatório (Excel)
            </button>
            <a href="/simulations" className="bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold py-2 px-4 rounded-xl text-xs">
              Gerir Simulações (15d)
            </a>
            <button onClick={handleLogout} className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs cursor-pointer">
              Sair
            </button>
          </div>
        </header>

        <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 mb-8 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div>
            <h3 className="text-sm font-bold text-gray-800 mb-2">Visão Macro e Simulações</h3>
            <select value={selectedSimId} onChange={(e) => handleSimulationChange(e.target.value)} className="px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold bg-gray-50 w-full cursor-pointer">
              <option value="all">Dashboard Geral Consolidado (Todas as Análises)</option>
              {simulations.map((sim) => (
                <option key={sim.id} value={sim.id}>{sim.title} ({new Date(sim.created_at).toLocaleDateString()})</option>
              ))}
            </select>
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-800 mb-2">Prazo de Entrega do Fornecedor (Lead Time)</h3>
            <div className="flex items-center gap-3">
              <input type="number" min="1" max="30" value={leadTime} onChange={(e) => handleLeadTimeChange(Number(e.target.value))} className="px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold bg-gray-50 w-32" />
              <span className="text-xs font-bold text-emerald-800">dias úteis (padrão: 5)</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
            <h3 className="text-xs font-bold uppercase text-gray-400 mb-2">Produtos Monitorados</h3>
            <p className="text-3xl font-extrabold text-emerald-900">{inventory.length}</p>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
            <h3 className="text-xs font-bold uppercase text-gray-400 mb-2">Ruptura Crítica</h3>
            <p className="text-3xl font-extrabold text-amber-600">{criticalCount}</p>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
            <h3 className="text-xs font-bold uppercase text-gray-400 mb-2">Motor Preditivo</h3>
            <p className="text-3xl font-extrabold text-blue-900">Ativo</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm p-8 border border-gray-100">
          <h3 className="text-base font-bold text-gray-800 mb-4">Inventário e Sugestão de Reposição</h3>
          {inventory.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-sm text-gray-500 mb-4">Nenhum produto associado a esta seleção.</p>
              <a href="/simulations" className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-6 rounded-xl text-sm">
                Gerir Simulações e Importar
              </a>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-gray-600">
                <thead className="bg-gray-100 text-gray-700 uppercase">
                  <tr>
                    <th className="p-3">Simulação</th>
                    <th className="p-3">SKU</th>
                    <th className="p-3">Produto</th>
                    <th className="p-3">Estoque</th>
                    <th className="p-3">Vendido (15d)</th>
                    <th className="p-3">CMD</th>
                    <th className="p-3">Dias Ruptura</th>
                    <th className="p-3">Sugestão Compra</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.map((prod) => (
                    <tr key={prod.id} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="p-3 font-semibold text-blue-800">{prod.simulationTitle}</td>
                      <td className="p-3 font-mono">{prod.sku}</td>
                      <td className="p-3 font-semibold text-gray-900">{prod.name}</td>
                      <td className="p-3 font-bold text-emerald-800">{prod.current_stock} un</td>
                      <td className="p-3 font-semibold">{prod.totalSold} un</td>
                      <td className="p-3">{prod.cmd} un/dia</td>
                      <td className="p-3 font-bold">{prod.daysToRuputre} {typeof prod.daysToRuputre === 'number' ? 'dias' : ''}</td>
                      <td className="p-3 font-extrabold text-emerald-700 bg-emerald-50/50">+{prod.suggestedOrder} un</td>
                      <td className="p-3"><span className={`px-2.5 py-1 rounded-full text-xs ${prod.riskBadge}`}>{prod.riskStatus}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
