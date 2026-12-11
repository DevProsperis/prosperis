'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import * as XLSX from 'xlsx'

export default function ImportPage() {
  const [token, setToken] = useState<string>('')
  const [store, setStore] = useState<any>(null)
  const [simId, setSimId] = useState<string | null>(null)
  const [simTitle, setSimTitle] = useState<string>('')
  const [planInfo, setPlanInfo] = useState<any>(null)
  const [monthSimulations, setMonthSimulations] = useState<number>(0)
  const [isBlocked, setIsBlocked] = useState(false)
  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState(false)

  const [stockFile, setStockFile] = useState<File | null>(null)
  const [salesFile, setSalesFile] = useState<File | null>(null)
  const [stockData, setStockData] = useState<any[]>([])
  const [salesData, setSalesData] = useState<any[]>([])
  const [importSummary, setImportSummary] = useState<string>('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setSimId(params.get('sim_id'))

    const fetchStore = async () => {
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
        setStore(accJson.store)
        setPlanInfo(accJson.plan)
        setMonthSimulations(Number(accJson.usage?.simulations_month || 0))
      }
      setLoading(false)
    }
    fetchStore()
  }, [])

  const parseSheet = (file: File, callback: (data: any[]) => void) => {
    const reader = new FileReader()
    reader.onload = (evt) => {
      const wb = XLSX.read(evt.target?.result, { type: 'binary' })
      const ws = wb.Sheets[wb.SheetNames[0]]
      callback(XLSX.utils.sheet_to_json(ws))
    }
    reader.readAsBinaryString(file)
  }

  const handleStockUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setStockFile(file)
    parseSheet(file, setStockData)
  }

  const handleSalesUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setSalesFile(file)
    parseSheet(file, setSalesData)
  }

  const handleConfirmImport = async () => {
    if (!store) return
    if (stockData.length === 0 && salesData.length === 0) {
      alert('Carregue pelo menos um ficheiro de estoque ou vendas.')
      return
    }

    setProcessing(true)
    try {
      const res = await fetch('/api/simulations/process', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          storeId: store.id,
          simId,
          simTitle,
          stockData,
          salesData,
        }),
      })

      const json = await res.json()
      if (!res.ok) {
        alert(json.error || 'Erro ao processar simulação.')
        setProcessing(false)
        return
      }

      setImportSummary(
        `Simulação "${json.simTitle}" concluída! ${json.productsCount} produtos analisados e salvos no histórico. A redirecionar...`
      )
      setTimeout(() => {
        window.location.href = '/'
      }, 1200)
    } catch (err: any) {
      alert(`Erro na importação: ${err.message}`)
      setProcessing(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] flex justify-center items-center text-emerald-900 font-semibold text-sm">
        A carregar...
      </main>
    )
  }

  if (isBlocked) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] flex flex-col justify-center items-center p-6">
        <div className="bg-white rounded-2xl border border-red-200 p-8 max-w-md text-center shadow-sm">
          <h1 className="text-lg font-extrabold text-red-700 mb-2">Acesso Suspenso por Pendência Financeira</h1>
          <p className="text-xs text-gray-600 mb-6">
            Regularize sua mensalidade vencida no painel inicial para liberar novas simulações.
          </p>
          <a href="/" className="bg-emerald-700 text-white font-semibold py-2.5 px-5 rounded-xl text-xs">
            Ir para Pagamento Pix
          </a>
        </div>
      </main>
    )
  }

  const maxProdLabel = planInfo?.isUnlimitedProducts ? 'Ilimitados' : `${planInfo?.max_products || 150} produtos/simulação`
  const maxSimLabel = planInfo?.isUnlimitedSimulations ? 'Ilimitadas' : `${monthSimulations} / ${planInfo?.max_simulations || 4} no mês`

  return (
    <main className="min-h-screen bg-[#F8F9FA] p-8 text-[#1A1A1A]">
      <div className="max-w-5xl mx-auto">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <h1 className="text-xl font-extrabold text-emerald-900">Nova Simulação de Compras</h1>
            <p className="text-xs text-gray-500 mt-1">
              Plano <strong className="text-gray-800">{planInfo?.name || 'Basic'}</strong> • Capacidade:{' '}
              <span className="font-bold text-emerald-800">{maxProdLabel}</span> • Simulações:{' '}
              <span className="font-bold text-gray-800">{maxSimLabel}</span>
            </p>
          </div>
          <a href="/" className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs">
            Voltar ao Dashboard
          </a>
        </header>

        {!simId && (
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 mb-6">
            <label className="text-xs font-bold text-gray-700 block mb-2">
              Nome / Identificação desta Simulação (opcional)
            </label>
            <input
              type="text"
              value={simTitle}
              onChange={(e) => setSimTitle(e.target.value)}
              placeholder="Ex: Compra Semanal - 2ª Semana Dezembro"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-xs outline-none focus:border-emerald-700"
            />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <h3 className="text-sm font-bold text-emerald-900 mb-1">1. Estoque Atual (com Lote e Validade)</h3>
            <p className="text-xs text-gray-500 mb-4">Colunas: SKU, Produto, Categoria, Estoque, Preco, Lote, Validade.</p>
            <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:border-emerald-600 bg-gray-50">
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleStockUpload} className="hidden" id="stock-upload" />
              <label htmlFor="stock-upload" className="cursor-pointer block">
                {stockFile ? (
                  <div>
                    <span className="font-bold text-emerald-800 text-xs block mb-1">{stockFile.name}</span>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-1 rounded-md font-semibold">Trocar ficheiro</span>
                  </div>
                ) : (
                  <span className="font-bold text-gray-700 text-xs">Selecionar Ficheiro de Estoque (.XLSX / .CSV)</span>
                )}
              </label>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <h3 className="text-sm font-bold text-blue-900 mb-1">2. Histórico de Vendas (15 dias)</h3>
            <p className="text-xs text-gray-500 mb-4">Colunas: SKU, Produto, Quantidade_Vendida, Data_Venda, Valor_Total.</p>
            <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:border-blue-600 bg-gray-50">
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleSalesUpload} className="hidden" id="sales-upload" />
              <label htmlFor="sales-upload" className="cursor-pointer block">
                {salesFile ? (
                  <div>
                    <span className="font-bold text-blue-800 text-xs block mb-1">{salesFile.name}</span>
                    <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-1 rounded-md font-semibold">Trocar ficheiro</span>
                  </div>
                ) : (
                  <span className="font-bold text-gray-700 text-xs">Selecionar Ficheiro de Vendas (.XLSX / .CSV)</span>
                )}
              </label>
            </div>
          </div>
        </div>

        {importSummary && (
          <div className="mb-8 p-4 text-sm bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200 text-center font-medium">
            {importSummary}
          </div>
        )}

        {(stockData.length > 0 || salesData.length > 0) && (
          <div className="bg-white rounded-2xl shadow-sm p-8 border border-gray-100">
            <h3 className="text-base font-bold text-gray-800 mb-4">Pré-visualização da Rodada</h3>
            {stockData.length > 0 && (
              <p className="text-xs text-emerald-800 font-semibold mb-3">Estoque carregado: {stockData.length} itens</p>
            )}
            {salesData.length > 0 && (
              <p className="text-xs text-blue-800 font-semibold mb-4">Vendas carregadas: {salesData.length} registos</p>
            )}
            <button
              onClick={handleConfirmImport}
              disabled={processing}
              className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-4 rounded-xl shadow-md text-sm cursor-pointer disabled:opacity-50"
            >
              {processing ? 'A processar simulação e arquivar resultado...' : 'Gerar Nova Simulação'}
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
