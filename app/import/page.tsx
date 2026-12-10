'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import * as XLSX from 'xlsx'

export default function ImportPage() {
  const [token, setToken] = useState<string>('')
  const [store, setStore] = useState<any>(null)
  const [simId, setSimId] = useState<string | null>(null)
  const [planInfo, setPlanInfo] = useState<any>(null)
  const [currentProductsCount, setCurrentProductsCount] = useState<number>(0)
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
        setCurrentProductsCount(Number(accJson.usage?.products || 0))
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

    const maxProducts = Number(planInfo?.max_products || 500)
    if (currentProductsCount + stockData.length > maxProducts) {
      alert(
        `Limite do plano ${planInfo?.name || 'Starter'} excedido: você possui ${currentProductsCount} SKUs e está tentando importar mais ${stockData.length} (limite máximo: ${maxProducts}).`
      )
      return
    }

    setProcessing(true)

    try {
      let stockCount = 0
      let salesCount = 0

      for (const row of stockData) {
        const sku = String(row.SKU || row.sku || row.Codigo || 'SKU-GENERICO')
        const name = String(row.Produto || row.nome || row.Descricao || 'Produto Sem Nome')
        const category = String(row.Categoria || row.categoria || 'Geral')
        const current_stock = Number(row.Estoque || row.quantidade || row.current_stock || 0)
        const selling_price = Number(row.Preco || row.preco || 0)
        const batch_number = String(row.Lote || row.batch_number || '')
        const expiration_date = row.Validade || row.expiration_date || null

        const { data: existing } = await supabase
          .from('products')
          .select('id')
          .eq('store_id', store.id)
          .eq('simulation_id', simId || null)
          .eq('sku', sku)
          .maybeSingle()

        if (existing) {
          await supabase
            .from('products')
            .update({ current_stock, selling_price, name, category, batch_number, expiration_date })
            .eq('id', existing.id)
        } else {
          await supabase.from('products').insert([
            {
              store_id: store.id,
              simulation_id: simId || null,
              sku,
              name,
              category,
              current_stock,
              selling_price,
              batch_number,
              expiration_date,
            },
          ])
        }
        stockCount++
      }

      for (const row of salesData) {
        const sku = String(row.SKU || row.sku || row.Codigo || 'SKU-GENERICO')
        const name = String(row.Produto || row.nome || 'Produto')
        const category = String(row.Categoria || row.categoria || 'Geral')
        const quantity_sold = Number(row.Quantidade_Vendida || row.Vendas || row.quantidade_vendida || 0)
        const sale_date = String(row.Data_Venda || row.data || new Date().toISOString().split('T')[0])
        const total_amount = Number(row.Valor_Total || row.valor_total || 0)

        let { data: prod } = await supabase
          .from('products')
          .select('id')
          .eq('store_id', store.id)
          .eq('simulation_id', simId || null)
          .eq('sku', sku)
          .maybeSingle()

        let productId = prod?.id
        if (!productId) {
          const { data: newProd } = await supabase
            .from('products')
            .insert([
              {
                store_id: store.id,
                simulation_id: simId || null,
                sku,
                name,
                category,
                current_stock: 0,
                selling_price: 0,
              },
            ])
            .select()
            .single()
          productId = newProd?.id
        }

        if (productId) {
          await supabase.from('sales_history').insert([
            {
              store_id: store.id,
              product_id: productId,
              quantity_sold,
              sale_date,
              total_amount,
            },
          ])
          salesCount++
        }
      }

      await fetch('/api/usage/log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          store_id: store.id,
          action_type: 'import_spreadsheets',
          details: `Importação concluída: ${stockCount} itens de estoque e ${salesCount} vendas`,
        }),
      })

      setImportSummary(`Sucesso! ${stockCount} itens de estoque e ${salesCount} registos de vendas gravados. A redirecionar...`)
      setTimeout(() => {
        window.location.href = '/'
      }, 1500)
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
            Regularize sua mensalidade vencida no painel inicial para liberar novas importações.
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
            <h1 className="text-xl font-extrabold text-emerald-900">Importação de Estoque e Vendas</h1>
            <p className="text-xs text-gray-500 mt-1">
              Capacidade do plano {planInfo?.name || 'Starter'}:{' '}
              <span className="font-bold text-gray-800">
                {currentProductsCount} / {planInfo?.max_products || 500} SKUs utilizados
              </span>
            </p>
          </div>
          <a href="/" className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs">
            Voltar ao Dashboard
          </a>
        </header>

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
            <h3 className="text-base font-bold text-gray-800 mb-4">Pré-visualização</h3>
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
              {processing ? 'A processar e a gravar...' : 'Confirmar Importação'}
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
