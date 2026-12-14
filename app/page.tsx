'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRealtimeQuota } from '../lib/useRealtimeQuota'
import { buildInventoryPrediction, PredictionSummary } from '../lib/prediction'
import { formatCEP, formatCNPJ, formatCPF, formatPhone } from '../lib/masks'
import * as XLSX from 'xlsx'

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
  const [purchaseFreqPreset, setPurchaseFreqPreset] = useState<string>('30')
  const [customFreqDays, setCustomFreqDays] = useState<number>(30)
  const purchaseFrequencyDays = purchaseFreqPreset === 'custom' ? (customFreqDays > 0 ? customFreqDays : 30) : Number(purchaseFreqPreset)

  // Estado de Bloqueio Financeiro / Administrativo
  const [isBlocked, setIsBlocked] = useState(false)
  const [blockReason, setBlockReason] = useState('')
  const [planName, setPlanName] = useState('Basic')
  const [purchaseOrderModalOpen, setPurchaseOrderModalOpen] = useState(false)
  const [poFilterMode, setPoFilterMode] = useState<'urgent' | 'all_suggested'>('urgent')
  const [poCopied, setPoCopied] = useState(false)
  const [poShowStock, setPoShowStock] = useState(false)

  useEffect(() => {
    const activeObj = simulations.find((s: any) => s.id === selectedSimId) || simulations[0] || null;
    const payload = {
      simulationId: selectedSimId || "all",
      simulationTitle: activeObj?.title || "Mais recente",
      leadTime: leadTime || 5,
      purchaseFrequencyDays,
    };
    try {
      sessionStorage.setItem("prosperis_active_sim_ctx", JSON.stringify(payload));
      window.dispatchEvent(new CustomEvent("prosperis:sim-context", { detail: payload }));
    } catch {}
  }, [selectedSimId, simulations, leadTime, purchaseFrequencyDays]);

  useEffect(() => {
    try {
      sessionStorage.setItem("prosperis_billing_blocked", isBlocked ? "1" : "0");
      window.dispatchEvent(new CustomEvent("prosperis:billing-lock", { detail: { blocked: isBlocked } }));
    } catch {}
  }, [isBlocked]);
  const [planStats, setPlanStats] = useState<any>(null)
  const liveQuota = useRealtimeQuota(accessToken || null, store?.id || null)

  // Mensalidades e Pix Mercado Pago
  const [openInvoices, setOpenInvoices] = useState<any[]>([])
  const [selectedInvoiceForPix, setSelectedInvoiceForPix] = useState<any>(null)
  const [pixLoading, setPixLoading] = useState(false)
  const [pixMode, setPixMode] = useState<'mercadopago' | 'static'>('mercadopago')
  const [pixQrDataUrl, setPixQrDataUrl] = useState<string>('')
  const [pixCopyPaste, setPixCopyPaste] = useState<string>('')
  const [pixTicketUrl, setPixTicketUrl] = useState<string>('')
  const [copiedField, setCopiedField] = useState<string>('')
  const [checkingPayment, setCheckingPayment] = useState(false)

  // Login
  const [email, setEmail] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [message, setMessage] = useState('')

  // Auto-cadastro completo
  const [onboardingForm, setOnboardingForm] = useState({
    full_name: '',
    cpf: '',
    phone: '',
    store_name: '',
    cnpj: '',
    zip_code: '',
    street: '',
    street_number: '',
    neighborhood: '',
    city: '',
    state_uf: '',
  })
  const [savingStore, setSavingStore] = useState(false)

  const fetchAccountAndInvoices = async (token: string) => {
    try {
      const [invRes, accRes] = await Promise.all([
        fetch(`/api/billing/invoices?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`/api/account?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        }),
      ])

      if (invRes.ok) {
        const json = await invRes.json()
        const opens = (json.invoices || []).filter((inv: any) => inv.status === 'open')
        setOpenInvoices(opens)
      }

      if (accRes.ok) {
        const accJson = await accRes.json()
        setIsBlocked(Boolean(accJson.access?.isBlocked))
        setBlockReason(accJson.access?.reason || '')
        if (accJson.plan?.name) setPlanName(accJson.plan.name)
          if (accJson.plan && accJson.usage) setPlanStats({ plan: accJson.plan, usage: accJson.usage })
        if (accJson.store) setStore(accJson.store)
      }
    } catch {
      // ignora falha pontual
    }
  }

  useEffect(() => {
    const checkAuthAndData = async () => {
      setLoading(true)
      const { data: { session } } = await supabase.auth.getSession()

      if (session?.user) {
        setUser(session.user)
        setAccessToken(session.access_token)
        setOnboardingForm((prev) => ({
          ...prev,
          full_name: session.user.user_metadata?.full_name || '',
        }))

        const accRes = await fetch(`/api/account?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${session.access_token}` },
        })

        let resolvedStore = null
        if (accRes.ok) {
          const accJson = await accRes.json()
          resolvedStore = accJson.store
          setIsBlocked(Boolean(accJson.access?.isBlocked))
          setBlockReason(accJson.access?.reason || '')
          if (accJson.plan?.name) setPlanName(accJson.plan.name)
        }

        if (resolvedStore) {
          setStore(resolvedStore)
          const { data: simData } = await supabase
            .from('inventory_simulations')
            .select('*')
            .eq('store_id', resolvedStore.id)
            .order('created_at', { ascending: false })

          if (simData) setSimulations(simData)

          const invRes = await fetch(`/api/billing/invoices?t=${Date.now()}`, {
            cache: 'no-store',
            headers: { Authorization: `Bearer ${session.access_token}` },
          })
          if (invRes.ok) {
            const invJson = await invRes.json()
            setOpenInvoices((invJson.invoices || []).filter((inv: any) => inv.status === 'open'))
          }

          await fetchInventory(resolvedStore.id, 'all', leadTime, purchaseFrequencyDays)
        }
      }
      setLoading(false)
    }
    checkAuthAndData()
  }, [])

  const handleOnboardingCep = async (raw: string) => {
    const formatted = formatCEP(raw)
    setOnboardingForm((prev) => ({ ...prev, zip_code: formatted }))
    const digits = raw.replace(/\D/g, '')
    if (digits.length === 8) {
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
        const addr = await res.json()
        if (!addr.erro) {
          setOnboardingForm((prev) => ({
            ...prev,
            street: addr.logradouro || prev.street,
            neighborhood: addr.bairro || prev.neighborhood,
            city: addr.localidade || prev.city,
            state_uf: (addr.uf || prev.state_uf).toUpperCase(),
          }))
        }
      } catch {
        // segue preenchimento manual
      }
    }
  }

  const openPixPaymentModal = async (invoice: any) => {
    if (!accessToken) return
    setSelectedInvoiceForPix(invoice)
    setPixLoading(true)
    setPixQrDataUrl('')
    setPixCopyPaste('')
    setPixTicketUrl('')
    setCopiedField('')

    try {
      const res = await fetch('/api/billing/pix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action: 'create_or_get', invoice_id: invoice.id }),
      })

      const json = await res.json()
      if (!res.ok) {
        alert(json.error || 'Erro ao gerar cobrança Pix.')
        setSelectedInvoiceForPix(null)
      } else if (json.alreadyPaid) {
        alert('Esta mensalidade já consta como paga no Mercado Pago!')
        await fetchAccountAndInvoices(accessToken)
        setSelectedInvoiceForPix(null)
      } else {
        setPixMode(json.mode || 'mercadopago')
        setPixCopyPaste(json.qr_code || '')
        setPixTicketUrl(json.ticket_url || '')
        if (json.qr_code_base64) {
          setPixQrDataUrl(`data:image/png;base64,${json.qr_code_base64}`)
        } else if (json.qr_code_data_url) {
          setPixQrDataUrl(json.qr_code_data_url)
        }
      }
    } catch {
      alert('Falha de comunicação ao gerar QR Code Pix.')
      setSelectedInvoiceForPix(null)
    } finally {
      setPixLoading(false)
    }
  }

  const handleCopyText = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text)
    setCopiedField(fieldName)
    setTimeout(() => setCopiedField(''), 2500)
  }

  const handleVerifyMercadoPagoPayment = async () => {
    if (!selectedInvoiceForPix || !accessToken) return
    setCheckingPayment(true)

    try {
      if (pixMode === 'mercadopago') {
        const res = await fetch('/api/billing/pix', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ action: 'check_status', invoice_id: selectedInvoiceForPix.id }),
        })
        const json = await res.json()
        if (json.paid) {
          alert('Pagamento confirmado pelo Mercado Pago! Seu acesso está totalmente liberado.')
          await fetchAccountAndInvoices(accessToken)
          if (store) await fetchInventory(store.id, selectedSimId, leadTime, purchaseFrequencyDays)
          setSelectedInvoiceForPix(null)
          return
        }
      }

      await fetch('/api/billing/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ invoice_id: selectedInvoiceForPix.id }),
      })

      alert('O Mercado Pago ainda não acusou a compensação (pode levar alguns segundos). Registramos seu aviso!')
      await fetchAccountAndInvoices(accessToken)
    } finally {
      setCheckingPayment(false)
    }
  }

  const fetchInventory = async (storeId: string, simId: string, currentLeadTime: number, currentFreqDays: number = purchaseFrequencyDays) => {
    let simQuery = supabase
      .from('inventory_simulations')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })

    if (simId && simId !== 'all') {
      simQuery = simQuery.eq('id', simId)
    } else {
      simQuery = simQuery.limit(1)
    }

    const { data: simRows } = await simQuery
    const activeSim = simRows?.[0]

    if (activeSim?.snapshot?.rawProducts && Array.isArray(activeSim.snapshot.rawProducts)) {
      const summary = buildInventoryPrediction(activeSim.snapshot.rawProducts, currentLeadTime, currentFreqDays)
      setPrediction(summary)
      return
    }

    let query = supabase
      .from('products')
      .select('*, sales_history(quantity_sold, sale_date), inventory_simulations(title)')
      .eq('store_id', storeId)

    if (simId && simId !== 'all') query = query.eq('simulation_id', simId)
    const { data: productData } = await query

    if (productData) {
      const summary = buildInventoryPrediction(productData, currentLeadTime, currentFreqDays)
      setPrediction(summary)
    }
  }

  const getPurchaseOrderItems = () => {
    const all = prediction?.items || []
    if (poFilterMode === 'urgent') {
      const urgent = all.filter((i: any) => Number(i.suggestedOrder || 0) > 0 && /cr[ií]tico|aten[cç][aã]o|hoje|semana/i.test(`${i.riskStatus} ${i.recommendedOrderDateStr}`))
      return urgent.length > 0 ? urgent : all.filter((i: any) => Number(i.suggestedOrder || 0) > 0)
    }
    return all.filter((i: any) => Number(i.suggestedOrder || 0) > 0)
  }

  const buildWhatsappOrderText = () => {
    const poItems = getPurchaseOrderItems()
    const todayBr = new Date().toLocaleDateString('pt-BR')
    const activeSim = simulations.find((s: any) => s.id === selectedSimId)
    const header = [
      `*ORDEM DE COMPRA - ${(store?.name || 'LOJA').toUpperCase()}*`,
      store?.cnpj ? `CNPJ: ${store.cnpj}` : null,
      `Data: ${todayBr} | Ciclo de compra: ${purchaseFrequencyDays}d | Lead Time: ${leadTime}d`,
      activeSim?.title ? `Referência: ${activeSim.title}` : null,
      `----------------------------------`,
    ].filter(Boolean).join('\n')

    const lines = poItems.map((it: any, idx: number) => {
      const tag = /cr[ií]tico/i.test(it.riskStatus) ? '🔴' : '🟡'
      const stockInfo = poShowStock ? ` (Estoque atual: ${it.current_stock} un)` : ''
      return `${idx + 1}. ${tag} *${it.name}* (SKU: ${it.sku})\n   Pedir: *+${it.suggestedOrder} un*${stockInfo}`
    })

    const totalUnits = poItems.reduce((acc: number, it: any) => acc + Number(it.suggestedOrder || 0), 0)
    const footer = [
      `----------------------------------`,
      `Total de itens: *${poItems.length} SKUs* | Volume total: *${totalUnits} unidades*`,
      `Gerado via Prosperis`,
    ].join('\n')

    return `${header}\n${lines.join('\n')}\n${footer}`
  }

  const handlePrintPurchaseOrderPdf = async () => {
    const poItems = getPurchaseOrderItems()
    if (poItems.length === 0) return alert('Nenhum item com sugestão de compra nesta seleção.')

    const todayBr = new Date().toLocaleDateString('pt-BR')
    const activeSim = simulations.find((s: any) => s.id === selectedSimId)
    const totalUnits = poItems.reduce((acc: number, it: any) => acc + Number(it.suggestedOrder || 0), 0)

    const rowsHtml = poItems.map((it: any, idx: number) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${idx + 1}</td>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;font-family:monospace;">${it.sku || '-'}</td>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;font-weight:600;">${it.name}</td>
        ${poShowStock ? `<td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${it.current_stock} un</td>` : ''}
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${it.daysToRuptureDisplay}d</td>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${it.recommendedOrderDateStr}</td>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;color:#065f46;">+${it.suggestedOrder} un</td>
      </tr>
    `).join('')

    const win = window.open('', '_blank', 'width=900,height=700')
    if (!win) return alert('Permita pop-ups no navegador para gerar o PDF da Ordem de Compra.')

    win.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>Ordem de Compra - ${store?.name || 'Prosperis'}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #111827; padding: 32px; font-size: 12px; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #065f46; padding-bottom: 14px; margin-bottom: 20px; }
          h1 { margin: 0; font-size: 20px; color: #064e3b; }
          .meta { color: #4b5563; font-size: 11px; margin-top: 4px; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th { background: #f3f4f6; text-align: left; padding: 8px; font-size: 10px; text-transform: uppercase; color: #374151; border-bottom: 1px solid #d1d5db; }
          .summary { margin-top: 18px; padding: 12px; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; display: flex; justify-content: space-between; font-weight: bold; color: #064e3b; }
          @media print { body { padding: 12px; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1>ORDEM DE COMPRA / REPOSIÇÃO</h1>
            <div class="meta"><strong>${store?.name || 'Estabelecimento'}</strong> ${store?.cnpj ? `• CNPJ: ${store.cnpj}` : ''} ${store?.city ? `• ${store.city}` : ''}</div>
            ${activeSim?.title ? `<div class="meta">Análise de referência: ${activeSim.title}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div><strong>Emissão:</strong> ${todayBr}</div>
            <div class="meta">Ciclo de compra: ${purchaseFrequencyDays} dias • Lead Time: ${leadTime} dias</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="text-align:center;">#</th>
              <th>SKU</th>
              <th>Produto</th>
              ${poShowStock ? '<th style="text-align:center;">Estoque</th>' : ''}
              <th style="text-align:center;">Ruptura</th>
              <th style="text-align:center;">Prazo Pedido</th>
              <th style="text-align:right;">Qtd. Pedir</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="summary">
          <span>Total de SKUs no pedido: ${poItems.length} itens</span>
          <span>Volume total sugerido: ${totalUnits} unidades</span>
        </div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `)
    win.document.close()

    if (store && accessToken) {
      await fetch('/api/usage/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          store_id: store.id,
          action_type: 'export_purchase_order_pdf',
          details: `Ordem de Compra PDF gerada com ${poItems.length} itens (${totalUnits} un)`,
        }),
      }).catch(() => {})
    }
  }

  const handleFrequencyPresetChange = async (preset: string) => {
    setPurchaseFreqPreset(preset)
    const nextDays = preset === 'custom' ? (customFreqDays > 0 ? customFreqDays : 30) : Number(preset)
    if (store) await fetchInventory(store.id, selectedSimId, leadTime, nextDays)
  }

  const handleCustomFrequencyChange = async (days: number) => {
    const safe = Math.max(1, Math.min(365, days || 1))
    setCustomFreqDays(safe)
    if (store && purchaseFreqPreset === 'custom') {
      await fetchInventory(store.id, selectedSimId, leadTime, safe)
    }
  }

  const handleSimulationChange = async (simId: string) => {
    setSelectedSimId(simId)
    if (store) {
      setLoading(true)
      await fetchInventory(store.id, simId, leadTime, purchaseFrequencyDays)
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

  const handleExportReport = async () => {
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

    if (store && accessToken) {
      await fetch('/api/usage/log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          store_id: store.id,
          action_type: 'export_excel',
          details: `Exportação do plano de compras (${items.length} produtos)`,
        }),
      })
    }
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
    if (!accessToken) return
    setSavingStore(true)

    const res = await fetch('/api/onboarding', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(onboardingForm),
    })

    const json = await res.json()
    if (!res.ok) {
      alert(`Erro: ${json.error}`)
    } else if (json.store) {
      setStore(json.store)
      await fetchAccountAndInvoices(accessToken)
    }
    setSavingStore(false)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setUser(null)
    setStore(null)
  }

  if (loading) {
    return (
      <main className="min-h-screen flex justify-center items-center text-emerald-900 font-semibold text-sm">
        A carregar o Prosperis...
      </main>
    )
  }

  // TELA INICIAL PÚBLICA (INDEXÁVEL PELO GOOGLE) + ACESSO
  if (!user) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] text-[#1A1A1A] flex flex-col justify-between">
        <header className="bg-white border-b border-gray-200">
          <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white font-bold flex items-center justify-center text-lg">
                P
              </div>
              <span className="text-xl font-extrabold tracking-tight text-emerald-950">Prosperis</span>
            </div>
            <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full">
              7 dias de teste grátis
            </span>
          </div>
        </header>

        <section className="max-w-7xl mx-auto px-6 py-12 md:py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center flex-1">
          {/* Conteúdo Institucional e SEO */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-block text-[11px] font-bold uppercase tracking-wider bg-blue-950 text-white px-3 py-1 rounded-md">
              Inteligência Preditiva para Estoque e Compras
            </div>
            <h1 className="text-3xl md:text-5xl font-extrabold text-gray-950 leading-tight">
              Saiba exatamente o que comprar, quando pedir e evite perdas por validade.
            </h1>
            <p className="text-sm md:text-base text-gray-600 leading-relaxed max-w-2xl">
              O <strong className="text-gray-900">Prosperis</strong> transforma suas planilhas de estoque e vendas em um plano de compras ordenado por urgência. Ideal para agropecuárias, pet shops, lojas de insumos e varejo comercial.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm">
                <h2 className="text-sm font-extrabold text-emerald-900 mb-1.5">Previsão de Ruptura</h2>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Calcula o Consumo Médio Diário (CMD) e avisa a data exata para emitir o pedido considerando o prazo do fornecedor.
                </p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm">
                <h2 className="text-sm font-extrabold text-emerald-900 mb-1.5">Lotes e Validade</h2>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Monitora vencimentos próximos e identifica capital parado em produtos sem giro nos últimos 15 dias.
                </p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-sm">
                <h2 className="text-sm font-extrabold text-emerald-900 mb-1.5">Importação Simples</h2>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Suba seus arquivos Excel ou CSV e exporte o relatório pronto de reposição em segundos.
                </p>
              </div>
            </div>
          </div>

          {/* Card de Login / Cadastro */}
          <div className="lg:col-span-5">
            <div className="max-w-md mx-auto w-full bg-white rounded-2xl shadow-xl p-8 border border-gray-100">
              <div className="text-center mb-6">
                <h2 className="text-2xl font-extrabold text-emerald-950">Acessar Plataforma</h2>
                <p className="text-xs text-gray-500 mt-1">
                  Entre na sua conta ou crie seu cadastro com 7 dias grátis
                </p>
              </div>

              {message && (
                <div className="mb-4 p-3 text-xs bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200 text-center font-medium">
                  {message}
                </div>
              )}

              <button
                onClick={handleGoogleLogin}
                type="button"
                className="w-full bg-white border border-gray-300 rounded-xl py-3 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50 mb-5 cursor-pointer transition-all shadow-sm"
              >
                Entrar com a Conta Google
              </button>

              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1">
                    E-mail Profissional
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contato@sualoja.com.br"
                    className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none focus:border-emerald-700"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-4 rounded-xl text-sm cursor-pointer transition-all"
                >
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
          </div>
        </section>

        {/* Tabela de Planos Oficiais Prosperis */}
        <section className="max-w-7xl mx-auto px-6 pb-16">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full">
              Planos Simples e Transparentes
            </span>
            <h2 className="text-2xl md:text-3xl font-extrabold text-gray-950 mt-3">
              Escolha o plano ideal para o ritmo de compras da sua loja
            </h2>
            <p className="text-xs md:text-sm text-gray-600 mt-2">
              Comece com 7 dias grátis. Sem fidelidade e sem precisar trocar seu sistema atual.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-7 shadow-sm flex flex-col justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-gray-900">Basic</h3>
                <p className="text-xs text-gray-500 mt-1">Para lojas de bairro e compras semanais</p>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-emerald-900">R$ 49,90</span>
                  <span className="text-xs text-gray-500">/mês</span>
                </div>
                <ul className="mt-6 space-y-2.5 text-xs text-gray-700 font-medium">
                  <li>✓ <strong>4 simulações</strong> por mês</li>
                  <li>✓ Até <strong>150 produtos</strong> por simulação</li>
                  <li>✓ <strong>30 consultas/mês</strong> no Assistente IA</li>
                  <li>✓ Alertas de ruptura, lote e validade (FEFO)</li>
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-gray-100 text-[11px] text-gray-500">
                7 dias grátis para testar
              </div>
            </div>

            <div className="bg-white rounded-2xl border-2 border-emerald-600 p-7 shadow-md flex flex-col justify-between relative">
              <span className="absolute -top-3 right-6 bg-emerald-600 text-white text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full">
                Mais Escolhido
              </span>
              <div>
                <h3 className="text-lg font-extrabold text-emerald-950">Pro</h3>
                <p className="text-xs text-gray-500 mt-1">Para agropecuárias e pet shops em crescimento</p>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-emerald-700">R$ 59,90</span>
                  <span className="text-xs text-gray-500">/mês</span>
                </div>
                <ul className="mt-6 space-y-2.5 text-xs text-gray-700 font-medium">
                  <li>✓ <strong>20 simulações</strong> por mês</li>
                  <li>✓ Até <strong>500 produtos</strong> por simulação</li>
                  <li>✓ <strong>90 consultas/mês</strong> no Assistente IA</li>
                  <li>✓ Histórico completo e exportação de compras</li>
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-gray-100 text-[11px] text-emerald-800 font-semibold">
                7 dias grátis para testar
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-7 shadow-sm flex flex-col justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-blue-950">Avançado</h3>
                <p className="text-xs text-gray-500 mt-1">Para operações de alto giro sem limites</p>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-blue-950">R$ 69,90</span>
                  <span className="text-xs text-gray-500">/mês</span>
                </div>
                <ul className="mt-6 space-y-2.5 text-xs text-gray-700 font-medium">
                  <li>✓ <strong>Simulações ilimitadas</strong></li>
                  <li>✓ <strong>Produtos ilimitados</strong> por simulação</li>
                  <li>✓ <strong>Consultas ilimitadas</strong> no Assistente IA</li>
                  <li>✓ Prioridade total e análises ilimitadas</li>
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-gray-100 text-[11px] text-gray-500">
                7 dias grátis para testar
              </div>
            </div>
          </div>
        </section>

        <footer className="bg-white border-t border-gray-200 py-5 px-6 text-center text-xs text-gray-500">
          Prosperis — Gestão Preditiva de Estoque e Inteligência Comercial
        </footer>
      </main>
    )
  }

  // ONBOARDING COMPLETO DO NOVO USUÁRIO
  if (!store) {
    return (
      <main className="min-h-screen flex flex-col justify-center items-center p-6">
        <div className="max-w-2xl w-full bg-white rounded-2xl shadow-xl p-8 border border-gray-100">
          <div className="text-center mb-6">
            <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-900 px-3 py-1 rounded-full">
              7 Dias de Teste Grátis Inclusos
            </span>
            <h1 className="text-2xl font-extrabold text-emerald-950 mt-2">Configure o seu Estabelecimento</h1>
            <p className="text-xs text-gray-500 mt-1">
              Preencha os dados abaixo para ativar seu painel preditivo e liberar seu período gratuito.
            </p>
          </div>

          <form onSubmit={handleCreateStore} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Seu Nome Completo</label>
                <input
                  type="text"
                  required
                  value={onboardingForm.full_name}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, full_name: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">CPF</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={onboardingForm.cpf}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, cpf: formatCPF(e.target.value) })}
                  placeholder="000.000.000-00"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">WhatsApp / Celular</label>
                <input
                  type="text"
                  inputMode="tel"
                  required
                  value={onboardingForm.phone}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, phone: formatPhone(e.target.value) })}
                  placeholder="(51) 99999-9999"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Nome da Loja / Empresa</label>
                <input
                  type="text"
                  required
                  value={onboardingForm.store_name}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, store_name: e.target.value })}
                  placeholder="Ex: Agropecuária Central"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">CNPJ</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={onboardingForm.cnpj}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, cnpj: formatCNPJ(e.target.value) })}
                  placeholder="00.000.000/0001-00"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
              <div>
                <label className="font-bold text-gray-700 block mb-1">CEP</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={onboardingForm.zip_code}
                  onChange={(e) => handleOnboardingCep(e.target.value)}
                  placeholder="00000-000"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div className="md:col-span-3">
                <label className="font-bold text-gray-700 block mb-1">Rua / Logradouro</label>
                <input
                  type="text"
                  value={onboardingForm.street}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, street: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">Número</label>
                <input
                  type="text"
                  value={onboardingForm.street_number}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, street_number: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">Bairro</label>
                <input
                  type="text"
                  value={onboardingForm.neighborhood}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, neighborhood: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="font-bold text-gray-700 block mb-1">Cidade</label>
                <input
                  type="text"
                  required
                  value={onboardingForm.city}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, city: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">UF</label>
                <input
                  type="text"
                  maxLength={2}
                  value={onboardingForm.state_uf}
                  onChange={(e) =>
                    setOnboardingForm({
                      ...onboardingForm,
                      state_uf: e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase(),
                    })
                  }
                  placeholder="RS"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingStore}
              className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-4 rounded-xl text-sm cursor-pointer shadow-md mt-2"
            >
              {savingStore ? 'A configurar painel...' : 'Concluir Cadastro e Acessar Dashboard'}
            </button>
          </form>
        </div>
      </main>
    )
  }

  const items = prediction?.items || []
  const criticalCount = prediction?.immediateBuy.length || 0

  const todayStr = new Date().toISOString().split('T')[0]
  const releasedInvoices = openInvoices.filter((inv: any) => inv?.due_date && todayStr >= String(inv.due_date).split('T')[0])
  const nextInvoice = releasedInvoices.length > 0 ? releasedInvoices[0] : null
  const graceLimitStr = nextInvoice?.due_date ? addDaysToDateStr(nextInvoice.due_date, 5) : ''
  const isPastGrace = Boolean(graceLimitStr && todayStr > graceLimitStr)
  const effectiveBlocked = Boolean(isBlocked || isPastGrace)

  return (
    <main className="min-h-screen p-8">
      <div className="max-w-7xl mx-auto">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white font-bold flex items-center justify-center text-sm">P</div>
              <h1 className="text-xl font-extrabold text-emerald-900">{store.name}</h1>
              <span className="text-[10px] font-bold uppercase bg-emerald-50 text-emerald-800 px-2.5 py-0.5 rounded-md">
                Plano {planName}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-1">CNPJ: {store.cnpj} • {store.city}</p>
          </div>
          <div className="flex flex-wrap gap-3 items-center">
            {!effectiveBlocked && (
              <>
                <button onClick={handleExportReport} className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2 px-4 rounded-xl text-xs cursor-pointer">
                  Exportar Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPoCopied(false)
                    setPurchaseOrderModalOpen(true)
                  }}
                  className="bg-blue-950 hover:bg-slate-900 text-white font-semibold py-2 px-4 rounded-xl text-xs cursor-pointer"
                >
                  Ordem de Compra (PDF / WhatsApp)
                </button>
                <a href="/simulations" className="bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold py-2 px-4 rounded-xl text-xs">
                  Gerir Simulações (15d)
                </a>
                <a href="/pagamentos" className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold py-2 px-4 rounded-xl text-xs flex items-center gap-1.5">
                  <span>Pagamentos</span>
                  {releasedInvoices.length > 0 && (
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                  )}
                </a>
                <a href="/account" className="bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold py-2 px-4 rounded-xl text-xs">
                  Minha Conta
                </a>
              </>
            )}
            <button onClick={handleLogout} className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs cursor-pointer">
              Sair
            </button>
          </div>
        </header>

        {/* TELA DE BLOQUEIO EFETIVO APÓS 5 DIAS DO VENCIMENTO */}
        {effectiveBlocked ? (
          <div className="bg-white rounded-2xl border border-red-200 shadow-lg p-8 md:p-10 max-w-2xl mx-auto my-10 text-center space-y-5">
            <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider bg-red-600 text-white px-3 py-1 rounded-full">
              Acesso Temporariamente Suspenso
            </span>
            <h2 className="text-2xl font-extrabold text-gray-900">
              Regularize sua mensalidade para continuar usando o Prosperis
            </h2>
            <p className="text-xs text-gray-600 leading-relaxed max-w-lg mx-auto">
              {blockReason || 'O prazo de tolerância de 5 dias após o vencimento foi encerrado.'}{' '}
              Assim que o pagamento via Pix for compensado, o acesso completo ao seu painel e aos seus dados será restabelecido automaticamente.
            </p>

            {nextInvoice && (
              <div className="bg-red-50/70 border border-red-200 rounded-2xl p-5 max-w-md mx-auto text-left text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">Referência:</span>
                  <span className="font-bold text-gray-900">
                    {formatMonthBR(nextInvoice.reference_month)} ({nextInvoice.plan_name})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Vencimento Original:</span>
                  <span className="font-bold text-red-700">{formatDateBR(nextInvoice.due_date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Valor a Pagar:</span>
                  <span className="text-base font-extrabold text-emerald-900">
                    R$ {Number(nextInvoice.amount).toFixed(2)}
                  </span>
                </div>

                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => openPixPaymentModal(nextInvoice)}
                    className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-3 px-6 rounded-xl text-xs shadow-md cursor-pointer"
                  >
                    Pagar via Pix Agora (Liberação Imediata)
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Aviso de Mensalidade Liberada para Pagamento (dentro dos 5 dias após vencimento) */}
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
                      Mensalidade Liberada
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

            {/* Mostrador de Consumo Mensal do Plano (Tempo Real) */}
            {(liveQuota.plan || planStats?.plan) && (() => {
              const p = liveQuota.plan || planStats.plan;
              const u = liveQuota.usage || planStats.usage || { simulations_month: 0, ai_queries_month: 0 };
              const localMonthSims = (simulations || []).filter((s: any) => {
                if (!s.created_at) return false;
                const d = new Date(s.created_at);
                const now = new Date();
                return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
              }).length;
              const simUsed = Math.max(Number(u.simulations_month || 0), localMonthSims);
              const simMax = Number(p.max_simulations || 4);
              const simAvail = Math.max(0, simMax - simUsed);
              const simPct = p.isUnlimitedSimulations ? 100 : Math.min(100, Math.round((simUsed / simMax) * 100));

              const aiUsed = Number(u.ai_queries_month || 0);
              const aiMax = Number(p.max_ai_queries || 30);
              const aiAvail = Math.max(0, aiMax - aiUsed);
              const aiPct = p.isUnlimitedAi ? 100 : Math.min(100, Math.round((aiUsed / aiMax) * 100));

              return (
                <div className="bg-white rounded-2xl shadow-sm p-5 border border-gray-100 mb-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-3 flex items-center justify-between md:block">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Plano Ativo</span>
                      </div>
                      <div className="text-sm font-extrabold text-emerald-950 flex items-center gap-2 mt-0.5">
                        <span>{p.name}</span>
                        <a href="/account" className="text-[10px] font-bold text-emerald-700 hover:underline">
                          Ver detalhes
                        </a>
                      </div>
                    </div>
                    <span className="text-[11px] text-gray-500 block mt-0.5">
                      {p.isUnlimitedProducts
                        ? "Produtos ilimitados/simulação"
                        : `Até ${p.max_products} prod./simulação`}
                    </span>
                  </div>

                  <div className="md:col-span-4 bg-gray-50/70 rounded-xl p-3 border border-gray-100">
                    <div className="flex justify-between text-[11px] font-semibold mb-1">
                      <span className="text-gray-600">Simulações (Mês)</span>
                      <span className="font-extrabold text-gray-900">
                        {p.isUnlimitedSimulations
                          ? `${simUsed} usadas • Ilimitado`
                          : `${simUsed} usadas • ${simAvail} disponíveis`}
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                      <div
                        className={`${!p.isUnlimitedSimulations && simPct >= 100 ? "bg-red-600" : !p.isUnlimitedSimulations && simPct >= 80 ? "bg-amber-500" : "bg-emerald-600"} h-full rounded-full transition-all duration-300`}
                        style={{ width: `${simPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="md:col-span-5 bg-gray-50/70 rounded-xl p-3 border border-gray-100">
                    <div className="flex justify-between text-[11px] font-semibold mb-1">
                      <span className="text-gray-600">Assistente IA (Mês)</span>
                      <span className="font-extrabold text-gray-900">
                        {p.isUnlimitedAi
                          ? `${aiUsed} usadas • Ilimitado`
                          : `${aiUsed} usadas • ${aiAvail} disponíveis`}
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                      <div
                        className={`${!p.isUnlimitedAi && aiPct >= 100 ? "bg-red-600" : !p.isUnlimitedAi && aiPct >= 80 ? "bg-amber-500" : "bg-blue-800"} h-full rounded-full transition-all duration-300`}
                        style={{ width: `${aiPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })()}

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
                  <input type="number" min="1" max="30" value={leadTime} onChange={(e) => handleLeadTimeChange(Number(e.target.value))} className="px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold bg-gray-50 w-24" />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block mb-1.5">
                    Frequência de Compras
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={purchaseFreqPreset}
                      onChange={(e) => handleFrequencyPresetChange(e.target.value)}
                      className="px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold bg-gray-50"
                    >
                      <option value="7">Semanalmente (7 dias)</option>
                      <option value="15">Quinzenalmente (15 dias)</option>
                      <option value="30">Mensalmente (30 dias)</option>
                      <option value="60">A cada 2 meses (60 dias)</option>
                      <option value="90">A cada 3 meses (90 dias)</option>
                      <option value="custom">Personalizado (Manual)</option>
                    </select>
                    {purchaseFreqPreset === 'custom' && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="1"
                          max="365"
                          value={customFreqDays}
                          onChange={(e) => handleCustomFrequencyChange(Number(e.target.value))}
                          className="px-3 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold bg-gray-50 w-20"
                        />
                        <span className="text-[11px] font-semibold text-gray-500">dias</span>
                      </div>
                    )}
                  </div>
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

            {/* RESUMOS INTELIGENTES E RECOMENDAÇÕES DE COMPRA */}
            {prediction && items.length > 0 && (
              <div className="space-y-6">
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
                      Baseado em janela de 15 dias + Ciclo de compra de <span className="font-bold text-gray-800">{purchaseFrequencyDays} dias</span> + Lead Time de <span className="font-bold text-gray-800">{leadTime} dias</span>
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

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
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
          </>
        )}
      </div>

      {/* Modal de Pagamento via Pix (Mercado Pago Oficial) */}
      {selectedInvoiceForPix && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 md:p-8 border border-gray-100 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-950 px-2.5 py-0.5 rounded-md">
                  {pixMode === 'mercadopago' ? 'Pix Oficial Mercado Pago' : 'Pagamento Pix'}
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

            {pixLoading ? (
              <div className="py-12 text-center text-xs font-semibold text-blue-950">
                Gerando QR Code oficial no Mercado Pago...
              </div>
            ) : (
              <>
                <div className="flex flex-col items-center justify-center bg-gray-50 rounded-2xl p-5 border border-gray-200 mb-5">
                  {pixQrDataUrl && (
                    <img
                      src={pixQrDataUrl}
                      alt="QR Code Pix Mercado Pago"
                      className="w-52 h-52 rounded-xl border border-gray-200 bg-white p-2 shadow-sm"
                    />
                  )}
                  <p className="text-[11px] text-gray-500 mt-3 text-center">
                    Abra o <span className="font-bold text-gray-700">aplicativo do seu banco</span>, entre na área{' '}
                    <span className="font-bold text-gray-700">Pix &gt; Pagar com QR Code</span> e aponte a câmera acima.
                  </p>
                </div>

                <div className="mb-5">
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

                {pixTicketUrl && (
                  <div className="mb-5 text-center">
                    <a
                      href={pixTicketUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold text-blue-800 hover:underline"
                    >
                      Abrir tela oficial de pagamento do Mercado Pago
                    </a>
                  </div>
                )}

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
                    disabled={checkingPayment}
                    onClick={handleVerifyMercadoPagoPayment}
                    className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer shadow-sm"
                  >
                    {checkingPayment ? 'Verificando no Mercado Pago...' : 'Já paguei — Verificar agora'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {purchaseOrderModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-gray-900">Exportar Ordem de Compra para Fornecedor</h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Gere um PDF limpo para impressão/e-mail ou envie a lista formatada direto pelo WhatsApp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPurchaseOrderModalOpen(false)}
                className="text-gray-400 hover:text-gray-700 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-50 p-3 rounded-xl border border-gray-200/80">
              <span className="font-bold text-gray-700">Escopo do Pedido:</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPoFilterMode('urgent')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${poFilterMode === 'urgent' ? 'bg-emerald-700 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}
                >
                  Apenas Urgentes / Semana ({(prediction?.items || []).filter((i: any) => Number(i.suggestedOrder || 0) > 0 && /cr[ií]tico|aten[cç][aã]o|hoje|semana/i.test(`${i.riskStatus} ${i.recommendedOrderDateStr}`)).length})
                </button>
                <button
                  type="button"
                  onClick={() => setPoFilterMode('all_suggested')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${poFilterMode === 'all_suggested' ? 'bg-emerald-700 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}
                >
                  Todos com Sugestão ({(prediction?.items || []).filter((i: any) => Number(i.suggestedOrder || 0) > 0).length})
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2.5 bg-gray-50 px-3.5 py-2.5 rounded-xl border border-gray-200/80 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={poShowStock}
                onChange={(e) => setPoShowStock(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
              />
              <span className="font-semibold text-gray-800">
                Exibir quantidade em estoque atual no pedido (PDF e WhatsApp)
              </span>
            </label>

            <div>
              <label className="font-bold text-gray-700 block mb-1.5">Prévia da Mensagem para WhatsApp:</label>
              <textarea
                readOnly
                rows={9}
                value={buildWhatsappOrderText()}
                className="w-full p-3 rounded-xl border border-gray-300 bg-gray-50 font-mono text-[11px] text-gray-800 leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(buildWhatsappOrderText())
                  setPoCopied(true)
                }}
                className="bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold py-2.5 px-4 rounded-xl cursor-pointer"
              >
                {poCopied ? '✓ Texto Copiado!' : 'Copiar Texto WhatsApp'}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(buildWhatsappOrderText())}`}
                target="_blank"
                rel="noreferrer"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl"
              >
                Enviar no WhatsApp
              </a>
              <button
                type="button"
                onClick={handlePrintPurchaseOrderPdf}
                className="bg-blue-950 hover:bg-slate-900 text-white font-bold py-2.5 px-5 rounded-xl cursor-pointer"
              >
                Gerar PDF / Imprimir
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
