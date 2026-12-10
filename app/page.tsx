'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { buildPixCopyPasteCode } from '../lib/pix'
import { buildInventoryPrediction, PredictionSummary } from '../lib/prediction'
import * as XLSX from 'xlsx'
import QRCode from 'qrcode'

function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  const yy = dt.getUTCFullYear()
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(dt.getUTCDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

function formatDateBR(dateStr: string): string {
  if (!dateStr) return '-'
  const parts = dateStr.split('T')[0].split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

function formatMonthBR(refMonth: string): string {
  if (!refMonth) return '-'
  const [y, m] = refMonth.split('-')
  return `${m}/${y}`
}

export default function Home() {
  const [user, setUser] = useState<any>(null)
  const [accessToken, setAccessToken] = useState<string>('')
  const [store, setStore] = useState<any>(null)
  const [simulations, setSimulations] = useState<any[]>([])
  const [selectedSimId, setSelectedSimId] = useState<string>('all')
  const [prediction, setPrediction] = useState<PredictionSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [leadTime, setLeadTime] = useState<number>(5)

  // Mensalidades e Pix do Usuário
  const [openInvoices, setOpenInvoices] = useState<any[]>([])
  const [pixConfig, setPixConfig] = useState<any>(null)
  const [selectedInvoiceForPix, setSelectedInvoiceForPix] = useState<any>(null)
  const [pixQrDataUrl, setPixQrDataUrl] = useState<string>('')
  const [pixCopyPaste, setPixCopyPaste] = useState<string>('')
  const [copiedField, setCopiedField] = useState<string>('')
  const [notifyingPaid, setNotifyingPaid] = useState(false)

  const [email, setEmail] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [message, setMessage] = useState('')

  const [storeName, setStoreName] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [city, setCity] = useState('')
  const [savingStore, setSavingStore] = useState(false)

  const fetchUserInvoices = async (token: string) => {
    try {
      const res = await fetch(`/api/billing/invoices?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        const json = await res.json()
        const opens = (json.invoices || []).filter((inv: any) => inv.status === 'open')
        setOpenInvoices(opens)
        setPixConfig(json.pix || null)
      }
    } catch {
      // ignora erro de rede pontual
    }
  }

  useEffect(() => {
    const checkAuthAndData = async () => {
      setLoading(true)
      const { data: { session } } = await supabase.auth.getSession()

      if (session?.user) {
        setUser(session.user)
        setAccessToken(session.access_token)

        const { data: storeData } = await supabase
          .from('stores')
          .select('*')
          .eq('user_id', session.user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (storeData) {
          setStore(storeData)
          const { data: simData } = await supabase
            .from('inventory_simulations')
            .select('*')
            .eq('store_id', storeData.id)
            .order('created_at', { ascending: false })

          if (simData) setSimulations(simData)
          await Promise.all([
            fetchInventory(storeData.id, 'all', leadTime),
            fetchUserInvoices(session.access_token),
          ])
        }
      }
      setLoading(false)
    }
    checkAuthAndData()
  }, [])

  const openPixPaymentModal = async (invoice: any) => {
    const cfg = pixConfig || {
      pix_key: 'dev.prosperis@gmail.com',
      pix_key_type: 'E-mail',
      pix_receiver_name: 'PROSPERIS TECNOLOGIA',
      pix_receiver_city: 'CACHOEIRA DO SUL',
      pix_bank_name: 'Instituição Financeira',
    }

    const txId = `PROSPERIS${(invoice.reference_month || '').replace('-', '')}`
    const brCode = buildPixCopyPasteCode({
      pixKey: cfg.pix_key,
      receiverName: cfg.pix_receiver_name,
      receiverCity: cfg.pix_receiver_city,
      amount: Number(invoice.amount || 0),
      txId,
    })

    const qrData = await QRCode.toDataURL(brCode, {
      width: 240,
      margin: 2,
      color: { dark: '#064e3b', light: '#ffffff' },
    })

    setPixCopyPaste(brCode)
    setPixQrDataUrl(qrData)
    setCopiedField('')
    setSelectedInvoiceForPix(invoice)
  }

  const handleCopyText = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text)
    setCopiedField(fieldName)
    setTimeout(() => setCopiedField(''), 2500)
  }

  const handleNotifyPayment = async () => {
    if (!selectedInvoiceForPix || !accessToken) return
    setNotifyingPaid(true)
    const res = await fetch('/api/billing/invoices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ invoice_id: selectedInvoiceForPix.id }),
    })
    if (res.ok) {
      alert('Aviso de pagamento enviado com sucesso! A baixa será confirmada em breve.')
      await fetchUserInvoices(accessToken)
      setSelectedInvoiceForPix(null)
    }
    setNotifyingPaid(false)
  }

  const fetchInventory = async (storeId: string, simId: string, currentLeadTime: number) => {
    let query = supabase
      .from('products')
      .select('*, sales_history(quantity_sold, sale_date), inventory_simulations(title)')
      .eq('store_id', storeId)

    if (simId !== 'all') query = query.eq('simulation_id', simId)
    const { data: productData } = await query

    if (productData) {
      const summary = buildInventoryPrediction(productData, currentLeadTime)
      setPrediction(summary)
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
    const items = prediction?.items || []
    if (items.length === 0) return alert('Não existem dados para exportar.')
    const reportData = items.map((item) => ({
      'Ordem Urgência': item.urgencyRank ? `${item.urgencyRank}º` : 'Não Comprar',
      Simulação: item.simulationTitle,
      SKU: item.sku,
      Produto: item.name,
      Categoria: item.category,
      'Estoque Atual': item.current_stock,
      'CMD (un/dia)': item.cmdFormatted,
      'Dias até Ruptura': item.daysToRuptureDisplay,
      'Ruptura Prevista': item.ruptureDateStr || '-',
      'Quando Comprar': item.recommendedOrderDateStr,
      'Sugestão de Compra': item.suggestedOrder,
      'Lote / Validade': item.expiration_date
        ? `${item.batch_number || '-'} (${formatDateBR(item.expiration_date)})`
        : '-',
      Status: item.riskStatus,
      Diagnóstico: item.urgencyReason,
    }))
    const ws = XLSX.utils.json_to_sheet(reportData)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Plano de Compras')
    XLSX.writeFile(wb, `Plano_Compras_${store?.name || 'Prosperis'}.xlsx`)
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

  const items = prediction?.items || []
  const criticalCount = prediction?.immediateBuy.length || 0

  const nextInvoice = openInvoices.length > 0 ? openInvoices[0] : null
  const graceLimitStr = nextInvoice?.due_date ? addDaysToDateStr(nextInvoice.due_date, 5) : ''
  const todayStr = new Date().toISOString().split('T')[0]
  const isPastGrace = graceLimitStr && todayStr > graceLimitStr

  return (
    <main className="min-h-screen p-8">
      <div className="max-w-7xl mx-auto">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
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
              Exportar Plano de Compras (Excel)
            </button>
            <a href="/simulations" className="bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold py-2 px-4 rounded-xl text-xs">
              Gerir Simulações (15d)
            </a>
            <button onClick={handleLogout} className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs cursor-pointer">
              Sair
            </button>
          </div>
        </header>

        {/* Aviso de Mensalidade Liberada para Pagamento (até 5 dias após o vencimento) */}
        {nextInvoice && (
          <div
            className={`rounded-2xl p-5 mb-8 border shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 ${
              isPastGrace
                ? 'bg-red-50 border-red-200 text-red-950'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md ${
                    isPastGrace ? 'bg-red-600 text-white' : 'bg-amber-500 text-white'
                  }`}
                >
                  {isPastGrace ? 'Mensalidade Vencida' : 'Mensalidade Liberada'}
                </span>
                <span className="text-xs font-extrabold">
                  Referência {formatMonthBR(nextInvoice.reference_month)} • Plano {nextInvoice.plan_name} • R${' '}
                  {Number(nextInvoice.amount).toFixed(2)}
                </span>
              </div>

              <p className="text-xs leading-relaxed">
                Sua mensalidade (vencimento em{' '}
                <span className="font-bold">{formatDateBR(nextInvoice.due_date)}</span>) está{' '}
                <span className="font-bold">liberada para pagamento em até 5 dias após o vencimento</span>{' '}
                (prazo limite até <span className="font-bold">{formatDateBR(graceLimitStr)}</span>).
                {nextInvoice.notes ? ` (${nextInvoice.notes})` : ''}
              </p>

              {nextInvoice.notified_paid_at && (
                <p className="text-[11px] font-semibold text-emerald-800">
                  Você já informou o pagamento Pix desta parcela. Aguardando confirmação financeira.
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => openPixPaymentModal(nextInvoice)}
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-3 px-6 rounded-xl text-xs shadow-md transition-all cursor-pointer"
              >
                Pagar via Pix
              </button>
            </div>
          </div>
        )}

        {/* Filtros e Lead Time */}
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
              <span className="text-xs font-bold text-emerald-800">dias úteis (recalcula datas de pedido automaticamente)</span>
            </div>
          </div>
        </div>

        {/* KPIs Preditivos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
            <h3 className="text-xs font-bold uppercase text-gray-400 mb-2">Produtos Monitorados</h3>
            <p className="text-3xl font-extrabold text-emerald-900">{items.length}</p>
            <span className="text-[11px] text-gray-500 mt-1 block">Ordenados por urgência de compra</span>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
            <h3 className="text-xs font-bold uppercase text-gray-400 mb-2">Comprar Hoje (Urgente)</h3>
            <p className="text-3xl font-extrabold text-red-600">{criticalCount}</p>
            <span className="text-[11px] text-red-600 font-medium mt-1 block">
              {prediction?.immediateTotalQty || 0} un necessárias imediatamente
            </span>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
            <h3 className="text-xs font-bold uppercase text-gray-400 mb-2">Programar (7 Dias)</h3>
            <p className="text-3xl font-extrabold text-amber-600">{prediction?.thisWeekBuy.length || 0}</p>
            <span className="text-[11px] text-gray-500 mt-1 block">Pedidos para esta semana</span>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
            <h3 className="text-xs font-bold uppercase text-gray-400 mb-2">Capital Parado (Sem Giro)</h3>
            <p className="text-2xl font-extrabold text-blue-900 mt-1">
              R$ {(prediction?.stagnantCapitalValue || 0).toFixed(2)}
            </p>
            <span className="text-[11px] text-gray-500 mt-1 block">
              {prediction?.expiringSoon.length || 0} item(ns) com validade &le; 30d
            </span>
          </div>
        </div>

        {/* Tabela Principal Ordenada por Prioridade */}
        <div className="bg-white rounded-2xl shadow-sm p-8 border border-gray-100 mb-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-gray-800">Inventário Priorizado por Urgência de Compra</h3>
              <p className="text-xs text-gray-500">
                Os itens no topo são os que precisam ser comprados primeiro para evitar ruptura de estoque.
              </p>
            </div>
          </div>

          {items.length === 0 ? (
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
                    <th className="p-3">Prioridade</th>
                    <th className="p-3">SKU</th>
                    <th className="p-3">Produto</th>
                    <th className="p-3">Estoque</th>
                    <th className="p-3">CMD</th>
                    <th className="p-3">Ruptura</th>
                    <th className="p-3">Quando Comprar</th>
                    <th className="p-3">Sugestão</th>
                    <th className="p-3">Validade / Lote</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((prod) => (
                    <tr key={prod.id} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="p-3">
                        {prod.urgencyRank ? (
                          <span
                            className={`inline-flex items-center justify-center px-2.5 py-1 rounded-lg font-extrabold text-xs ${
                              prod.orderUrgencyBucket === 'immediate'
                                ? 'bg-red-600 text-white'
                                : prod.orderUrgencyBucket === 'this_week'
                                ? 'bg-amber-500 text-white'
                                : 'bg-blue-900 text-white'
                            }`}
                          >
                            {prod.urgencyRank}º
                          </span>
                        ) : (
                          <span className="text-[11px] text-gray-400 font-semibold">—</span>
                        )}
                      </td>
                      <td className="p-3 font-mono">{prod.sku}</td>
                      <td className="p-3">
                        <div className="font-semibold text-gray-900">{prod.name}</div>
                        <div className="text-[11px] text-gray-400">{prod.simulationTitle}</div>
                      </td>
                      <td className="p-3 font-bold text-emerald-800">{prod.current_stock} un</td>
                      <td className="p-3">{prod.cmdFormatted} un/dia</td>
                      <td className="p-3">
                        <div className="font-bold text-gray-800">
                          {prod.daysToRuptureDisplay} {typeof prod.daysToRuptureDisplay === 'number' ? 'dias' : ''}
                        </div>
                        {prod.ruptureDateStr && (
                          <div className="text-[10px] text-gray-400">Prev: {prod.ruptureDateStr}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <span
                          className={`font-bold text-xs ${
                            prod.orderUrgencyBucket === 'immediate'
                              ? 'text-red-700'
                              : prod.orderUrgencyBucket === 'this_week'
                              ? 'text-amber-700'
                              : prod.orderUrgencyBucket === 'no_buy'
                              ? 'text-gray-400'
                              : 'text-blue-900'
                          }`}
                        >
                          {prod.recommendedOrderDateStr}
                        </span>
                      </td>
                      <td className="p-3 font-extrabold text-emerald-700 bg-emerald-50/50">
                        +{prod.suggestedOrder} un
                      </td>
                      <td className="p-3">
                        {prod.expiration_date ? (
                          <div>
                            <div className="text-[11px] font-semibold text-gray-700">
                              {formatDateBR(prod.expiration_date)}
                            </div>
                            {prod.expirationAlert && (
                              <span className="text-[10px] font-bold text-red-600 block">
                                {prod.expirationAlert}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className={`px-2.5 py-1 rounded-full text-xs ${prod.riskBadge}`}>{prod.riskStatus}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* SEÇÃO DE RESUMOS INTELIGENTES E RECOMENDAÇÕES DE COMPRA */}
        {prediction && items.length > 0 && (
          <div className="space-y-6">
            {/* Bloco 1: Diagnóstico Estratégico da Predição */}
            <div className="bg-white rounded-2xl shadow-sm p-6 md:p-8 border border-gray-100">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-4 pb-4 border-b border-gray-100">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-md">
                    Síntese Inteligente de Reposição
                  </span>
                  <h3 className="text-lg font-extrabold text-gray-900 mt-1">
                    Plano Recomendado de Compras e Ordem de Prioridade
                  </h3>
                </div>
                <div className="text-xs text-gray-500">
                  Baseado em janela de 15 dias + Lead Time de <span className="font-bold text-gray-800">{leadTime} dias</span>
                </div>
              </div>

              <div className="space-y-3">
                {prediction.executiveInsights.map((text, index) => (
                  <div
                    key={index}
                    className="p-4 rounded-xl bg-gray-50 border border-gray-200/80 text-xs text-gray-800 leading-relaxed"
                  >
                    {text}
                  </div>
                ))}
              </div>
            </div>

            {/* Bloco 2: Cronograma Acionável em 3 Colunas */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Coluna 1: Comprar Primeiro (Hoje) */}
              <div className="bg-white rounded-2xl shadow-sm border border-red-200 overflow-hidden flex flex-col">
                <div className="bg-red-600 text-white px-5 py-3.5 flex justify-between items-center">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider">1. Comprar Primeiro (Hoje)</h4>
                    <p className="text-[11px] text-red-100">Ruptura antes ou no limite da entrega</p>
                  </div>
                  <span className="bg-white/20 text-white font-extrabold text-xs px-2.5 py-1 rounded-lg">
                    {prediction.immediateBuy.length}
                  </span>
                </div>

                <div className="p-5 space-y-3 flex-1">
                  {prediction.immediateBuy.length === 0 ? (
                    <p className="text-xs text-gray-500 py-4">Nenhum item em estado crítico hoje.</p>
                  ) : (
                    prediction.immediateBuy.map((item) => (
                      <div key={item.id} className="p-3.5 rounded-xl bg-red-50/50 border border-red-100 space-y-1.5">
                        <div className="flex justify-between items-start gap-2">
                          <span className="text-xs font-extrabold text-gray-900">
                            {item.urgencyRank}º • {item.name}
                          </span>
                          <span className="shrink-0 text-xs font-extrabold text-red-700 bg-white px-2 py-0.5 rounded-md border border-red-200">
                            +{item.suggestedOrder} un
                          </span>
                        </div>
                        <div className="text-[11px] text-gray-600 font-mono">
                          SKU: {item.sku} • Estoque: {item.current_stock} un ({item.daysToRuptureDisplay}d)
                        </div>
                        <p className="text-[11px] text-red-900 leading-snug">{item.urgencyReason}</p>
                        {item.expirationAlert && (
                          <p className="text-[10px] font-bold text-amber-800 bg-amber-100/80 px-2 py-1 rounded-md">
                            {item.expirationAlert} — Fracionar compra para não perder lote.
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Coluna 2: Programar Compra Esta Semana */}
              <div className="bg-white rounded-2xl shadow-sm border border-amber-200 overflow-hidden flex flex-col">
                <div className="bg-amber-500 text-white px-5 py-3.5 flex justify-between items-center">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider">2. Programar (Próximos 7 Dias)</h4>
                    <p className="text-[11px] text-amber-50">Agendar pedido na data indicada</p>
                  </div>
                  <span className="bg-white/20 text-white font-extrabold text-xs px-2.5 py-1 rounded-lg">
                    {prediction.thisWeekBuy.length}
                  </span>
                </div>

                <div className="p-5 space-y-3 flex-1">
                  {prediction.thisWeekBuy.length === 0 ? (
                    <p className="text-xs text-gray-500 py-4">Nenhum pedido programado para os próximos 7 dias.</p>
                  ) : (
                    prediction.thisWeekBuy.map((item) => (
                      <div key={item.id} className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-100 space-y-1.5">
                        <div className="flex justify-between items-start gap-2">
                          <span className="text-xs font-extrabold text-gray-900">
                            {item.urgencyRank}º • {item.name}
                          </span>
                          <span className="shrink-0 text-xs font-extrabold text-amber-800 bg-white px-2 py-0.5 rounded-md border border-amber-200">
                            +{item.suggestedOrder} un
                          </span>
                        </div>
                        <div className="text-[11px] font-bold text-amber-900">
                          Janela recomendada: {item.recommendedOrderDateStr}
                        </div>
                        <p className="text-[11px] text-gray-600 leading-snug">{item.urgencyReason}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Coluna 3: Compra Futura & Itens Não Recomendados */}
              <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden flex flex-col">
                <div className="bg-blue-950 text-white px-5 py-3.5 flex justify-between items-center">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider">3. Compra Futura & Sem Giro</h4>
                    <p className="text-[11px] text-blue-200">Cobertura alta ou bloqueio por falta de saída</p>
                  </div>
                  <span className="bg-white/20 text-white font-extrabold text-xs px-2.5 py-1 rounded-lg">
                    {prediction.plannedBuy.length + prediction.noBuyOrStagnant.length}
                  </span>
                </div>

                <div className="p-5 space-y-3 flex-1">
                  {prediction.plannedBuy.map((item) => (
                    <div key={item.id} className="p-3.5 rounded-xl bg-blue-50/40 border border-blue-100 space-y-1">
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-xs font-bold text-gray-900">
                          {item.urgencyRank}º • {item.name}
                        </span>
                        <span className="shrink-0 text-[11px] font-bold text-blue-900">
                          +{item.suggestedOrder} un
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-blue-800">
                        {item.recommendedOrderDateStr}
                      </div>
                      <p className="text-[11px] text-gray-600">{item.urgencyReason}</p>
                    </div>
                  ))}

                  {prediction.noBuyOrStagnant.map((item) => (
                    <div key={item.id} className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-xs font-bold text-gray-800">{item.name}</span>
                        <span className="shrink-0 text-[10px] font-extrabold uppercase bg-gray-200 text-gray-700 px-2 py-0.5 rounded-md">
                          Não Comprar
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-600">{item.urgencyReason}</p>
                      {item.expirationAlert && (
                        <p className="text-[10px] font-bold text-red-600">{item.expirationAlert}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Pagamento via Pix com QR Code e Informações */}
      {selectedInvoiceForPix && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 md:p-8 border border-gray-100 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-md">
                  Pagamento Instantâneo Pix
                </span>
                <h2 className="text-lg font-extrabold text-gray-900 mt-1">
                  Mensalidade {formatMonthBR(selectedInvoiceForPix.reference_month)} — {selectedInvoiceForPix.plan_name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoiceForPix(null)}
                className="text-gray-400 hover:text-gray-700 font-bold text-sm px-2 py-1 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 mb-5 flex justify-between items-center">
              <div>
                <span className="text-[11px] text-emerald-900 block">Valor a Pagar</span>
                <span className="text-2xl font-extrabold text-emerald-950">
                  R$ {Number(selectedInvoiceForPix.amount).toFixed(2)}
                </span>
              </div>
              <div className="text-right text-[11px] text-emerald-900">
                <div>Vencimento: <span className="font-bold">{formatDateBR(selectedInvoiceForPix.due_date)}</span></div>
                <div>
                  Pagável até:{' '}
                  <span className="font-bold">
                    {formatDateBR(addDaysToDateStr(selectedInvoiceForPix.due_date, 5))}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center bg-gray-50 rounded-2xl p-5 border border-gray-200 mb-5">
              {pixQrDataUrl && (
                <img
                  src={pixQrDataUrl}
                  alt="QR Code Pix"
                  className="w-48 h-48 rounded-xl border border-gray-200 bg-white p-2 shadow-sm"
                />
              )}
              <p className="text-[11px] text-gray-500 mt-3 text-center">
                Abra o aplicativo do seu banco, escolha <span className="font-bold text-gray-700">Pagar com QR Code</span> e aponte a câmera acima.
              </p>
            </div>

            <div className="space-y-2.5 text-xs bg-white border border-gray-200 rounded-xl p-4 mb-4">
              <div className="flex justify-between items-center border-b border-gray-100 pb-2">
                <span className="text-gray-500">Favorecido / Recebedor:</span>
                <span className="font-bold text-gray-900">{pixConfig?.pix_receiver_name || 'PROSPERIS TECNOLOGIA'}</span>
              </div>
              <div className="flex justify-between items-center border-b border-gray-100 pb-2">
                <span className="text-gray-500">Instituição / Banco:</span>
                <span className="font-semibold text-gray-800">{pixConfig?.pix_bank_name || 'Instituição Financeira'}</span>
              </div>
              <div className="flex justify-between items-center border-b border-gray-100 pb-2">
                <span className="text-gray-500">Cidade:</span>
                <span className="font-semibold text-gray-800">{pixConfig?.pix_receiver_city || 'CACHOEIRA DO SUL'}</span>
              </div>
              <div className="flex justify-between items-center pt-0.5 gap-2">
                <div>
                  <span className="text-gray-500 block text-[11px]">
                    Chave Pix ({pixConfig?.pix_key_type || 'E-mail'}):
                  </span>
                  <span className="font-mono font-bold text-emerald-900 break-all">
                    {pixConfig?.pix_key || 'dev.prosperis@gmail.com'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText(pixConfig?.pix_key || 'dev.prosperis@gmail.com', 'key')}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-[11px] cursor-pointer"
                >
                  {copiedField === 'key' ? 'Copiada!' : 'Copiar Chave'}
                </button>
              </div>
            </div>

            <div className="mb-6">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1">
                Pix Copia e Cola
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={pixCopyPaste}
                  className="flex-1 px-3 py-2.5 rounded-xl border border-gray-300 bg-gray-50 text-[11px] font-mono text-gray-700 outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleCopyText(pixCopyPaste, 'brcode')}
                  className="px-4 py-2.5 rounded-xl bg-blue-950 hover:bg-blue-900 text-white font-bold text-xs cursor-pointer shrink-0"
                >
                  {copiedField === 'brcode' ? 'Copiado!' : 'Copiar Código'}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 justify-end pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setSelectedInvoiceForPix(null)}
                className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-xs cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={notifyingPaid}
                onClick={handleNotifyPayment}
                className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer shadow-sm"
              >
                {notifyingPaid ? 'A registrar...' : 'Já realizei o pagamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
