'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { buildYearScheduleForUser, getTrialSummary } from '../../../../../lib/billing'

const MONTHS = [
  { num: 1, short: 'JAN', name: 'Janeiro' },
  { num: 2, short: 'FEV', name: 'Fevereiro' },
  { num: 3, short: 'MAR', name: 'Março' },
  { num: 4, short: 'ABR', name: 'Abril' },
  { num: 5, short: 'MAI', name: 'Maio' },
  { num: 6, short: 'JUN', name: 'Junho' },
  { num: 7, short: 'JUL', name: 'Julho' },
  { num: 8, short: 'AGO', name: 'Agosto' },
  { num: 9, short: 'SET', name: 'Setembro' },
  { num: 10, short: 'OUT', name: 'Outubro' },
  { num: 11, short: 'NOV', name: 'Novembro' },
  { num: 12, short: 'DEZ', name: 'Dezembro' },
]

export default function UserFinanceiroPage() {
  const params = useParams()
  const userId = params.id as string
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear())

  const [subForm, setSubForm] = useState({
    plan_id: '',
    plan_name: 'Starter',
    amount: 97,
    due_day: 10,
    status: 'active',
    payment_method: 'Pix',
  })

  // Modal de Baixa Rápida
  const [modalMonth, setModalMonth] = useState<any>(null)
  const [baixaForm, setBaixaForm] = useState({
    amount: 0,
    payment_method: 'Pix',
    paid_date: new Date().toISOString().split('T')[0],
    notes: '',
  })

  // Modal de Edição / Personalização de Mensalidade
  const [editModalMonth, setEditModalMonth] = useState<any>(null)
  const [editForm, setEditForm] = useState({
    plan_name: 'Starter',
    amount: 0,
    due_date: '',
    status: 'open',
    payment_method: 'Pix',
    paid_date: new Date().toISOString().split('T')[0],
    notes: '',
  })

  const getPass = () => sessionStorage.getItem('prosperis_admin_pass') || ''

  const loadData = async () => {
    setLoading(true)
    const res = await fetch(`/api/admin/users/${userId}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'x-admin-password': getPass() },
    })
    const json = await res.json()
    if (res.ok) {
      setData(json)
      const matchedPlan = (json.plans || []).find((p: any) => p.id === json.subscription?.plan_id)
      setSubForm({
        plan_id: json.subscription?.plan_id || matchedPlan?.id || '',
        plan_name: json.subscription?.plan_name || matchedPlan?.name || 'Starter',
        amount: Number(json.subscription?.amount ?? matchedPlan?.price_monthly ?? 97),
        due_day: Number(json.store?.due_day || 10),
        status: json.subscription?.status || 'active',
        payment_method: json.subscription?.payment_method || 'Pix',
      })
    }
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [userId])

  const handlePlanSelect = (planId: string) => {
    const found = data?.plans?.find((p: any) => p.id === planId)
    if (found) {
      setSubForm({
        ...subForm,
        plan_id: found.id,
        plan_name: found.name,
        amount: Number(found.price_monthly),
      })
    } else {
      setSubForm({ ...subForm, plan_id: '' })
    }
  }

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!data?.store?.id) {
      alert('Este cliente ainda não possui loja vinculada. Preencha os dados da loja na aba "Técnica & Cadastro" primeiro.')
      return
    }
    setSaving(true)

    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: 'update_subscription',
        store_id: data.store.id,
        ...subForm,
      }),
    })

    if (res.ok) {
      alert('Configuração do plano e vencimento atualizada!')
      await loadData()
    }
    setSaving(false)
  }

  const handleGenerateCarne = async (singleMonth?: number) => {
    if (!data?.store?.id) {
      alert('Cadastre a loja do cliente na aba "Técnica & Cadastro" antes de gerar mensalidades.')
      return
    }
    setSaving(true)
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: 'generate_carne',
        store_id: data.store.id,
        year: selectedYear,
        plan_name: subForm.plan_name,
        amount: subForm.amount,
        due_day: subForm.due_day,
        payment_method: subForm.payment_method,
        single_month: singleMonth || null,
      }),
    })

    const json = await res.json()
    if (res.ok) {
      if (!singleMonth) {
        alert(
          json.created > 0
            ? `${json.created} mensalidade(s) gerada(s) para ${selectedYear} a partir do cadastro!`
            : `Todas as mensalidades elegíveis de ${selectedYear} já foram geradas.`
        )
      }
      await loadData()
    } else {
      alert(`Aviso: ${json.error}`)
    }
    setSaving(false)
  }

  const handleResetToDefault = async (singleMonth?: number, monthLabel?: string) => {
    if (!data?.store?.id) return
    const confirmMsg = singleMonth
      ? `Voltar a mensalidade de ${monthLabel}/${selectedYear} para o valor e vencimento pré-definidos pelo plano?`
      : `ATENÇÃO: Isso vai restaurar TODAS as mensalidades elegíveis de ${selectedYear} para os valores e vencimentos pré-definidos (7 dias grátis + 1ª proporcional + mensalidade padrão). Continuar?`

    if (!confirm(confirmMsg)) return

    setSaving(true)
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: 'reset_to_default',
        store_id: data.store.id,
        year: selectedYear,
        single_month: singleMonth || null,
        plan_name: subForm.plan_name,
        amount: subForm.amount,
        due_day: subForm.due_day,
        payment_method: subForm.payment_method,
      }),
    })

    const json = await res.json()
    if (res.ok) {
      setEditModalMonth(null)
      await loadData()
    } else {
      alert(`Aviso: ${json.error}`)
    }
    setSaving(false)
  }

  const trialSummary = getTrialSummary(data?.user?.created_at, subForm.amount)

  // Calcula o cronograma pré-definido do ano selecionado para comparação e restauração
  const predefinedSchedule = buildYearScheduleForUser({
    createdAtIso: data?.user?.created_at,
    targetYear: selectedYear,
    monthlyPrice: subForm.amount,
    dueDay: subForm.due_day,
  })
  const predefinedMap = new Map(predefinedSchedule.items.map((item) => [item.reference_month, item]))

  const openBaixaModal = (monthObj: any, invoice: any) => {
    const mm = String(monthObj.num).padStart(2, '0')
    const dd = String(Math.min(28, Math.max(1, subForm.due_day))).padStart(2, '0')
    const refMonth = `${selectedYear}-${mm}`
    const pre = predefinedMap.get(refMonth)

    setModalMonth({
      ...monthObj,
      refMonth,
      dueDate: invoice?.due_date || pre?.due_date || `${refMonth}-${dd}`,
      invoice,
    })
    setBaixaForm({
      amount: Number(invoice?.amount ?? pre?.amount ?? subForm.amount),
      payment_method: invoice?.payment_method || subForm.payment_method || 'Pix',
      paid_date: new Date().toISOString().split('T')[0],
      notes: invoice?.notes ?? pre?.notes ?? '',
    })
  }

  const openEditModal = (monthObj: any, invoice: any) => {
    const mm = String(monthObj.num).padStart(2, '0')
    const dd = String(Math.min(28, Math.max(1, subForm.due_day))).padStart(2, '0')
    const refMonth = `${selectedYear}-${mm}`
    const pre = predefinedMap.get(refMonth)

    setEditModalMonth({
      ...monthObj,
      refMonth,
      invoice,
      predefined: pre || null,
    })

    setEditForm({
      plan_name: invoice?.plan_name || subForm.plan_name,
      amount: Number(invoice?.amount ?? pre?.amount ?? subForm.amount),
      due_date: invoice?.due_date || pre?.due_date || `${refMonth}-${dd}`,
      status: invoice?.status || pre?.status || 'open',
      payment_method: invoice?.payment_method || subForm.payment_method || 'Pix',
      paid_date: invoice?.paid_at
        ? new Date(invoice.paid_at).toISOString().split('T')[0]
        : new Date().toISOString().split('T')[0],
      notes: invoice?.notes ?? pre?.notes ?? '',
    })
  }

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editModalMonth || !data?.store?.id) {
      alert('Cadastre a loja do cliente na aba "Técnica & Cadastro" antes de salvar.')
      return
    }
    setSaving(true)

    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: 'set_month_status',
        store_id: data.store.id,
        invoice_id: editModalMonth.invoice?.id || null,
        reference_month: editModalMonth.refMonth,
        due_date: editForm.due_date,
        plan_name: editForm.plan_name,
        amount: Number(editForm.amount),
        status: editForm.status,
        payment_method: editForm.payment_method,
        paid_at: editForm.status === 'paid' ? new Date(`${editForm.paid_date}T12:00:00`).toISOString() : null,
        notes: editForm.notes,
      }),
    })

    const json = await res.json()
    if (res.ok) {
      setEditModalMonth(null)
      await loadData()
    } else {
      alert(`Erro: ${json.error}`)
    }
    setSaving(false)
  }

  const handleConfirmBaixa = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!modalMonth || !data?.store?.id) return
    setSaving(true)

    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: 'set_month_status',
        store_id: data.store.id,
        invoice_id: modalMonth.invoice?.id || null,
        reference_month: modalMonth.refMonth,
        due_date: modalMonth.dueDate,
        plan_name: modalMonth.invoice?.plan_name || subForm.plan_name,
        amount: baixaForm.amount,
        status: 'paid',
        payment_method: baixaForm.payment_method,
        paid_at: new Date(`${baixaForm.paid_date}T12:00:00`).toISOString(),
        notes: baixaForm.notes,
      }),
    })

    if (res.ok) {
      setModalMonth(null)
      await loadData()
    }
    setSaving(false)
  }

  const handleChangeInvoiceStatus = async (monthObj: any, invoice: any, newStatus: 'open' | 'waived') => {
    if (!data?.store?.id) return
    const msg =
      newStatus === 'open'
        ? `Estornar pagamento de ${monthObj.name}/${selectedYear} e reabrir cobrança?`
        : `Marcar ${monthObj.name}/${selectedYear} como ISENTO?`
    if (!confirm(msg)) return

    setSaving(true)
    const mm = String(monthObj.num).padStart(2, '0')
    const dd = String(Math.min(28, Math.max(1, subForm.due_day))).padStart(2, '0')
    const refMonth = `${selectedYear}-${mm}`

    await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: 'set_month_status',
        store_id: data.store.id,
        invoice_id: invoice?.id || null,
        reference_month: refMonth,
        due_date: invoice?.due_date || `${refMonth}-${dd}`,
        plan_name: invoice?.plan_name || subForm.plan_name,
        amount: Number(invoice?.amount ?? subForm.amount),
        status: newStatus,
        payment_method: invoice?.payment_method || subForm.payment_method,
        notes: invoice?.notes || '',
      }),
    })

    await loadData()
    setSaving(false)
  }

  if (loading) return <div className="p-8 text-center text-xs text-gray-500">A carregar carnê e dados financeiros...</div>

  const allPayments: any[] = data?.payments || []
  const yearPayments = allPayments.filter((p) => p.reference_month?.startsWith(`${selectedYear}-`))
  const todayStr = new Date().toISOString().split('T')[0]

  let totalPaidYear = 0
  let totalOpenYear = 0
  let totalOverdueYear = 0

  const monthCards = MONTHS.map((m) => {
    const mm = String(m.num).padStart(2, '0')
    const refMonth = `${selectedYear}-${mm}`
    const inv = yearPayments.find((p) => p.reference_month === refMonth)
    const pre = predefinedMap.get(refMonth)
    const isBeforeCreation = refMonth < trialSummary.createdYearMonth
    const isFirstBillable = refMonth === trialSummary.billingStartYearMonth
    const isPureTrialMonth = refMonth === trialSummary.createdYearMonth && refMonth < trialSummary.billingStartYearMonth

    let computedStatus: 'paid' | 'overdue' | 'open' | 'waived' | 'unbilled' | 'pre_signup' = 'unbilled'
    if (inv) {
      if (inv.status === 'paid') {
        computedStatus = 'paid'
        totalPaidYear += Number(inv.amount || 0)
      } else if (inv.status === 'waived') {
        computedStatus = 'waived'
      } else if (inv.due_date && inv.due_date < todayStr) {
        computedStatus = 'overdue'
        totalOverdueYear += Number(inv.amount || 0)
      } else {
        computedStatus = 'open'
        totalOpenYear += Number(inv.amount || 0)
      }
    } else if (isBeforeCreation) {
      computedStatus = 'pre_signup'
    }

    const expectedAmount = inv
      ? Number(inv.amount)
      : pre
      ? Number(pre.amount)
      : Number(subForm.amount)

    const isCustomized = Boolean(
      inv &&
        pre &&
        (Math.abs(Number(inv.amount) - Number(pre.amount)) > 0.009 ||
          (inv.due_date && inv.due_date !== pre.due_date) ||
          (inv.plan_name && inv.plan_name !== subForm.plan_name))
    )

    return {
      ...m,
      refMonth,
      inv,
      pre,
      computedStatus,
      isFirstBillable,
      isPureTrialMonth,
      expectedAmount,
      isCustomized,
    }
  })

  return (
    <div className="space-y-6">
      {/* Faixa Informativa: Regra de 7 Dias Grátis e 1ª Proporcional */}
      <div className="bg-blue-950 text-white rounded-2xl p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
            Regra Pré-definida • 7 Dias Grátis + 1ª Proporcional
          </div>
          <p className="text-xs text-blue-50">
            Usuário cadastrado em{' '}
            <span className="font-bold text-white">
              {String(trialSummary.createdDateStr || "").split('-').reverse().join('/')}
            </span>
            . Período gratuito de 7 dias até{' '}
            <span className="font-bold text-white">
              {String(trialSummary.billingStartDateStr || "").split('-').reverse().join('/')}
            </span>
            .
          </p>
        </div>
        <div className="bg-white/10 rounded-xl px-4 py-2.5 text-xs">
          <span className="text-blue-200 block text-[11px]">
            1ª Mensalidade Pré-definida ({String(trialSummary.billingStartYearMonth || "").split('-').reverse().join('/')} • {trialSummary.billableDays}/{trialSummary.daysInBillingMonth} dias):
          </span>
          <span className="font-extrabold text-emerald-300 text-sm">
            R$ {Number(trialSummary.proRataAmount || 0).toFixed(2)}
          </span>
        </div>
      </div>

      {/* Barra de Resumo Financeiro do Ano */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-400">Recebido em {selectedYear}</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">R$ {Number(totalPaidYear || 0).toFixed(2)}</p>
          <p className="text-[11px] text-emerald-600 mt-0.5">
            {monthCards.filter((c) => c.computedStatus === 'paid').length} mês(es) pago(s)
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-400">Em Aberto ({selectedYear})</p>
          <p className="text-2xl font-extrabold text-blue-900 mt-1">R$ {Number(totalOpenYear || 0).toFixed(2)}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Parcelas a vencer</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-400">Vencido / Atrasado</p>
          <p className="text-2xl font-extrabold text-red-600 mt-1">R$ {Number(totalOverdueYear || 0).toFixed(2)}</p>
          <p className="text-[11px] text-red-500 mt-0.5">
            {monthCards.filter((c) => c.computedStatus === 'overdue').length} mensalidade(s) vencida(s)
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-400">Plano Integral & Vencimento</p>
          <p className="text-lg font-extrabold text-gray-900 mt-1">
            {subForm.plan_name} • R$ {Number(subForm.amount).toFixed(2)}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">Todo dia {subForm.due_day} do mês</p>
        </div>
      </div>

      {/* Grade Visual de Mensalidades (Estilo MK-AUTH) */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 mb-6 border-b border-gray-100">
          <div>
            <h2 className="text-base font-extrabold text-gray-900">Controle de Mensalidades (Carnê Anual)</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Edite valores e vencimentos livremente, gere novas parcelas ou restaure qualquer mês para a regra pré-definida.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-gray-100 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setSelectedYear((y) => y - 1)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-gray-700 hover:bg-white cursor-pointer"
              >
                &lt; {selectedYear - 1}
              </button>
              <span className="px-4 py-1.5 text-xs font-extrabold text-emerald-950 bg-white rounded-lg shadow-sm">
                {selectedYear}
              </span>
              <button
                type="button"
                onClick={() => setSelectedYear((y) => y + 1)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-gray-700 hover:bg-white cursor-pointer"
              >
                {selectedYear + 1} &gt;
              </button>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleGenerateCarne()}
              className="bg-blue-950 hover:bg-blue-900 text-white font-semibold py-2 px-4 rounded-xl text-xs shadow-sm cursor-pointer"
            >
              Gerar Carnê {selectedYear}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleResetToDefault()}
              className="bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold py-2 px-4 rounded-xl text-xs border border-gray-300 cursor-pointer"
            >
              Restaurar Pré-definido ({selectedYear})
            </button>
          </div>
        </div>

        {/* Legenda */}
        <div className="flex flex-wrap gap-4 text-[11px] font-semibold text-gray-600 mb-5">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-emerald-600 inline-block" /> Pago
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-blue-900 inline-block" /> Em Aberto
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-red-600 inline-block" /> Vencido
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-gray-500 inline-block" /> Teste Grátis / Isento
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-gray-200 inline-block" /> Não Gerado / Pré-Cadastro
          </span>
        </div>

        {/* Grid 12 Meses */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {monthCards.map((m) => {
            const headerStyles: Record<string, string> = {
              paid: 'bg-emerald-600 text-white',
              overdue: 'bg-red-600 text-white',
              open: 'bg-blue-900 text-white',
              waived: 'bg-gray-600 text-white',
              unbilled: 'bg-gray-200 text-gray-700',
              pre_signup: 'bg-gray-100 text-gray-400',
            }

            const statusLabels: Record<string, string> = {
              paid: 'PAGO',
              overdue: 'VENCIDO',
              open: 'EM ABERTO',
              waived: m.isPureTrialMonth && !m.isCustomized ? '7 DIAS GRÁTIS' : 'ISENTO',
              unbilled: 'NÃO GERADO',
              pre_signup: 'PRÉ-CADASTRO',
            }

            const cardBorder: Record<string, string> = {
              paid: 'border-emerald-200 bg-emerald-50/20',
              overdue: 'border-red-200 bg-red-50/20',
              open: 'border-blue-200 bg-white',
              waived: 'border-gray-200 bg-gray-50',
              unbilled: 'border-dashed border-gray-300 bg-gray-50/50',
              pre_signup: 'border-gray-100 bg-gray-50/30 opacity-60',
            }

            return (
              <div
                key={m.num}
                className={`rounded-2xl border overflow-hidden flex flex-col justify-between transition-all ${cardBorder[m.computedStatus]}`}
              >
                <div>
                  <div className={`px-4 py-2 flex justify-between items-center ${headerStyles[m.computedStatus]}`}>
                    <span className="font-extrabold text-xs tracking-wide">
                      {m.short} / {selectedYear}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider">
                      {statusLabels[m.computedStatus]}
                    </span>
                  </div>

                  <div className="p-4 space-y-1.5 text-xs">
                    {m.computedStatus === 'pre_signup' ? (
                      <div className="text-[11px] text-gray-400 py-2">
                        Cliente ainda não era cadastrado neste mês.
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-gray-900 text-sm">
                            R$ {Number(m.expectedAmount || 0).toFixed(2)}
                          </span>
                          {m.isCustomized ? (
                            <span className="text-[10px] font-bold bg-purple-100 text-purple-900 px-2 py-0.5 rounded-md">
                              Alterado
                            </span>
                          ) : m.isFirstBillable ? (
                            <span className="text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-md">
                              Proporcional ({trialSummary.billableDays}/{trialSummary.daysInBillingMonth}d)
                            </span>
                          ) : null}
                        </div>

                        {m.inv ? (
                          <>
                            <div className="text-[11px] text-gray-500">
                              Vencimento:{' '}
                              <span className="font-semibold text-gray-700">
                                {m.inv.due_date
                                  ? String(m.inv.due_date || "").split('-').reverse().join('/')
                                  : `${String(subForm.due_day).padStart(2, '0')}/${String(m.num).padStart(2, '0')}/${selectedYear}`}
                              </span>
                            </div>
                            <div className="text-[11px] text-gray-500">
                              Plano: <span className="font-semibold text-gray-700">{m.inv.plan_name || subForm.plan_name}</span>
                            </div>
                            {m.inv.notes && (
                              <div className="text-[10px] text-gray-500 italic">{m.inv.notes}</div>
                            )}
                            {m.computedStatus === 'paid' && (
                              <div className="text-[11px] text-emerald-700 font-semibold pt-1">
                                Pago em {m.inv.paid_at ? new Date(m.inv.paid_at).toLocaleDateString() : '-'} ({m.inv.payment_method})
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="text-[11px] text-gray-400">
                            {m.isPureTrialMonth
                              ? 'Coberto pelos 7 dias de teste grátis'
                              : `Pré-definido: dia ${String(subForm.due_day).padStart(2, '0')}/${String(m.num).padStart(2, '0')}`}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Ações do Mês */}
                {m.computedStatus !== 'pre_signup' && (
                  <div className="px-3.5 py-2.5 bg-white/90 border-t border-gray-100 space-y-1.5">
                    {m.computedStatus === 'paid' ? (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleChangeInvoiceStatus(m, m.inv, 'open')}
                          className="w-full py-1.5 px-3 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[11px] cursor-pointer"
                        >
                          Estornar Pagamento
                        </button>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => openEditModal(m, m.inv)}
                            className="py-1.5 px-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-[11px] cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleResetToDefault(m.num, m.name)}
                            className="py-1.5 px-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-900 font-semibold text-[11px] cursor-pointer"
                          >
                            Padrão
                          </button>
                        </div>
                      </>
                    ) : m.computedStatus === 'unbilled' ? (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleGenerateCarne(m.num)}
                          className="w-full py-1.5 px-3 rounded-lg bg-blue-950 hover:bg-blue-900 text-white font-bold text-[11px] cursor-pointer"
                        >
                          Gerar Parcela
                        </button>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => openEditModal(m, null)}
                            className="py-1.5 px-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-[11px] cursor-pointer"
                          >
                            Editar / Criar
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => openBaixaModal(m, null)}
                            className="py-1.5 px-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-[11px] cursor-pointer"
                          >
                            Baixar Pago
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => openBaixaModal(m, m.inv)}
                            className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer"
                          >
                            Dar Baixa
                          </button>
                          {m.computedStatus !== 'waived' && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleChangeInvoiceStatus(m, m.inv, 'waived')}
                              className="py-1.5 px-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 font-semibold text-[11px] cursor-pointer"
                            >
                              Isentar
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => openEditModal(m, m.inv)}
                            className="py-1.5 px-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-[11px] cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleResetToDefault(m.num, m.name)}
                            className="py-1.5 px-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-900 font-semibold text-[11px] cursor-pointer"
                          >
                            Padrão
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Configuração Base do Contrato / Assinatura */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-bold text-gray-900 mb-4">Parâmetros Pré-definidos do Contrato do Cliente</h2>
        <form onSubmit={handleSaveSubscription} className="grid grid-cols-1 md:grid-cols-5 gap-4 text-xs items-end">
          <div>
            <label className="font-bold text-gray-700 block mb-1">Plano Contratado</label>
            <select
              value={subForm.plan_id}
              onChange={(e) => handlePlanSelect(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white"
            >
              <option value="">Personalizado ({subForm.plan_name})</option>
              {(data?.plans || []).map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name} — R$ {Number(p.price_monthly).toFixed(2)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Valor Mensal Integral (R$)</label>
            <input
              type="number"
              step="0.01"
              value={subForm.amount}
              onChange={(e) => setSubForm({ ...subForm, amount: Number(e.target.value) })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
            />
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Dia de Vencimento</label>
            <input
              type="number"
              min="1"
              max="28"
              value={subForm.due_day}
              onChange={(e) => setSubForm({ ...subForm, due_day: Number(e.target.value) })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
            />
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Forma Padrão</label>
            <select
              value={subForm.payment_method}
              onChange={(e) => setSubForm({ ...subForm, payment_method: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white"
            >
              <option value="Pix">Pix</option>
              <option value="Cartão de Crédito">Cartão de Crédito</option>
              <option value="Boleto">Boleto Bancário</option>
              <option value="Dinheiro">Dinheiro</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2.5 px-4 rounded-xl cursor-pointer"
          >
            {saving ? 'A guardar...' : 'Salvar Contrato'}
          </button>
        </form>
      </div>

      {/* Modal de Edição / Personalização Completa da Mensalidade */}
      {editModalMonth && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 border border-gray-100">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="text-base font-extrabold text-gray-900">
                  Alterar Mensalidade — {editModalMonth.name}/{selectedYear}
                </h3>
                {editModalMonth.predefined && (
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Pré-definido para este mês: <span className="font-bold">R$ {Number(editModalMonth.predefined.amount).toFixed(2)}</span>{' '}
                    (venc. {String(editModalMonth.predefined.due_date || "").split('-').reverse().join('/')})
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEditModalMonth(null)}
                className="text-xs font-bold text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <form onSubmit={handleSaveEditModal} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Valor da Mensalidade (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editForm.amount}
                    onChange={(e) => setEditForm({ ...editForm, amount: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 font-bold"
                  />
                </div>

                <div>
                  <label className="font-bold text-gray-700 block mb-1">Data de Vencimento</label>
                  <input
                    type="date"
                    required
                    value={editForm.due_date}
                    onChange={(e) => setEditForm({ ...editForm, due_date: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Nome do Plano na Parcela</label>
                  <input
                    type="text"
                    required
                    value={editForm.plan_name}
                    onChange={(e) => setEditForm({ ...editForm, plan_name: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                  />
                </div>

                <div>
                  <label className="font-bold text-gray-700 block mb-1">Status da Parcela</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white"
                  >
                    <option value="open">Em Aberto (Liberada para Pagamento)</option>
                    <option value="paid">Pago</option>
                    <option value="waived">Isento / Grátis</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Forma de Pagamento</label>
                  <select
                    value={editForm.payment_method}
                    onChange={(e) => setEditForm({ ...editForm, payment_method: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white"
                  >
                    <option value="Pix">Pix</option>
                    <option value="Cartão de Crédito">Cartão de Crédito</option>
                    <option value="Boleto">Boleto Bancário</option>
                    <option value="Dinheiro">Dinheiro</option>
                  </select>
                </div>

                {editForm.status === 'paid' && (
                  <div>
                    <label className="font-bold text-gray-700 block mb-1">Data do Pagamento</label>
                    <input
                      type="date"
                      required
                      value={editForm.paid_date}
                      onChange={(e) => setEditForm({ ...editForm, paid_date: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Observação / Descrição da Parcela</label>
                <input
                  type="text"
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  placeholder="Ex: Desconto promocional, acordo, proporcional..."
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleResetToDefault(editModalMonth.num, editModalMonth.name)}
                  className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 font-bold cursor-pointer"
                >
                  Voltar ao Pré-definido
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditModalMonth(null)}
                    className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                  >
                    {saving ? 'A salvar...' : 'Salvar Mensalidade'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Baixa Rápida de Pagamento */}
      {modalMonth && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-gray-100">
            <h3 className="text-base font-extrabold text-gray-900">
              Confirmar Recebimento — {modalMonth.name}/{selectedYear}
            </h3>
            <p className="text-xs text-gray-500 mb-4">Vencimento: {String(modalMonth.dueDate || "").split('-').reverse().join('/')}</p>

            <form onSubmit={handleConfirmBaixa} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Valor Recebido (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={baixaForm.amount}
                  onChange={(e) => setBaixaForm({ ...baixaForm, amount: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Data do Pagamento</label>
                  <input
                    type="date"
                    required
                    value={baixaForm.paid_date}
                    onChange={(e) => setBaixaForm({ ...baixaForm, paid_date: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Forma de Pagamento</label>
                  <select
                    value={baixaForm.payment_method}
                    onChange={(e) => setBaixaForm({ ...baixaForm, payment_method: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white"
                  >
                    <option value="Pix">Pix</option>
                    <option value="Cartão de Crédito">Cartão de Crédito</option>
                    <option value="Boleto">Boleto Bancário</option>
                    <option value="Dinheiro">Dinheiro</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Observação / Comprovante</label>
                <input
                  type="text"
                  value={baixaForm.notes}
                  onChange={(e) => setBaixaForm({ ...baixaForm, notes: e.target.value })}
                  placeholder="Opcional"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalMonth(null)}
                  className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                >
                  {saving ? 'A baixar...' : 'Confirmar Baixa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
