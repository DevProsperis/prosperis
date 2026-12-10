'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { buildPixCopyPasteCode } from '../lib/pix'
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
  const [inventory, setInventory] = useState<any[]>([])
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

  // Seleciona a mensalidade mais próxima em aberto para exibir o aviso no painel do usuário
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

            {/* Resumo de Valor e Prazo */}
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

            {/* QR Code Pix */}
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

            {/* Dados do Recebedor e Chave Pix */}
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

            {/* Código Pix Copia e Cola */}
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

            {/* Rodapé do Modal */}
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
