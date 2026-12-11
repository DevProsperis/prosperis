'use client'

import { useEffect, useState } from 'react'
import * as XLSX from 'xlsx'

const MONTHS = [
  { value: '01', short: 'JAN', label: 'Janeiro' },
  { value: '02', short: 'FEV', label: 'Fevereiro' },
  { value: '03', short: 'MAR', label: 'Março' },
  { value: '04', short: 'ABR', label: 'Abril' },
  { value: '05', short: 'MAI', label: 'Maio' },
  { value: '06', short: 'JUN', label: 'Junho' },
  { value: '07', short: 'JUL', label: 'Julho' },
  { value: '08', short: 'AGO', label: 'Agosto' },
  { value: '09', short: 'SET', label: 'Setembro' },
  { value: '10', short: 'OUT', label: 'Outubro' },
  { value: '11', short: 'NOV', label: 'Novembro' },
  { value: '12', short: 'DEZ', label: 'Dezembro' },
]

function formatDateBR(dateStr?: string | null) {
  if (!dateStr) return '-'
  const clean = String(dateStr).split('T')[0]
  const parts = clean.split('-')
  if (parts.length !== 3) return clean
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

function formatMonthRef(ref?: string | null) {
  if (!ref || !ref.includes('-')) return ref || '-'
  const [y, m] = ref.split('-')
  return `${m}/${y}`
}

export default function AdminCashierPage() {
  const now = new Date()
  const [year, setYear] = useState<number>(now.getFullYear())
  const [month, setMonth] = useState<string>(String(now.getMonth() + 1).padStart(2, '0'))
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [basis, setBasis] = useState<'reference' | 'payment_date'>('reference')
  const [searchTerm, setSearchTerm] = useState<string>('')

  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)

  const loadCashier = async (
    targetYear = year,
    targetMonth = month,
    targetStatus = statusFilter,
    targetBasis = basis
  ) => {
    setLoading(true)
    try {
      const pass = typeof window !== 'undefined' ? sessionStorage.getItem('prosperis_admin_pass') || '' : ''
      const params = new URLSearchParams({
        year: String(targetYear),
        month: targetMonth,
        status: targetStatus,
        basis: targetBasis,
        t: String(Date.now()),
      })
      const res = await fetch(`/api/admin/cashier?${params.toString()}`, {
        cache: 'no-store',
        headers: { 'x-admin-password': pass },
      })
      if (res.ok) {
        const json = await res.json()
        setData(json)
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCashier(year, month, statusFilter, basis)
  }, [year, month, statusFilter, basis])

  const handleTogglePaymentStatus = async (tx: any, nextStatus: 'paid' | 'open') => {
    const confirmMsg =
      nextStatus === 'paid'
        ? `Confirmar baixa manual de R$ ${Number(tx.amount).toFixed(2)} (${tx.store_name} - ${formatMonthRef(tx.reference_month)})?`
        : `Estornar pagamento de R$ ${Number(tx.amount).toFixed(2)} (${tx.store_name}) para Em Aberto?`
    if (!confirm(confirmMsg)) return

    setActionLoadingId(tx.id)
    try {
      const pass = sessionStorage.getItem('prosperis_admin_pass') || ''
      const res = await fetch('/api/admin/payments', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-password': pass,
        },
        body: JSON.stringify({
          id: tx.id,
          status: nextStatus,
          payment_method: nextStatus === 'paid' ? 'Pix' : tx.payment_method || 'Pix',
          paid_at: nextStatus === 'paid' ? new Date().toISOString() : null,
        }),
      })
      if (res.ok) {
        await loadCashier(year, month, statusFilter, basis)
      } else {
        const err = await res.json().catch(() => ({}))
        alert(err.error || 'Erro ao atualizar lançamento no caixa.')
      }
    } finally {
      setActionLoadingId(null)
    }
  }

  const transactions = Array.isArray(data?.transactions) ? data.transactions : []
  const monthlySummary = Array.isArray(data?.monthlySummary) ? data.monthlySummary : []
  const kpis = data?.kpis || {}

  const filteredBySearch = transactions.filter((tx: any) => {
    if (!searchTerm.trim()) return true
    const q = searchTerm.toLowerCase()
    return (
      String(tx.store_name || '').toLowerCase().includes(q) ||
      String(tx.client_name || '').toLowerCase().includes(q) ||
      String(tx.store_cnpj || '').toLowerCase().includes(q) ||
      String(tx.plan_name || '').toLowerCase().includes(q)
    )
  })

  const handleExportExcel = () => {
    if (filteredBySearch.length === 0) {
      alert('Não há lançamentos neste filtro para exportar.')
      return
    }
    const rows = filteredBySearch.map((tx: any) => ({
      Competência: formatMonthRef(tx.reference_month),
      Vencimento: formatDateBR(tx.due_date),
      'Data Pagamento': tx.paid_at ? formatDateBR(tx.paid_at) : '-',
      Cliente: tx.client_name,
      Estabelecimento: tx.store_name,
      CNPJ: tx.store_cnpj || '-',
      Plano: tx.plan_name,
      'Forma Pagamento': tx.mp_payment_id ? 'Pix (Mercado Pago)' : tx.payment_method || 'Pix',
      'Valor (R$)': Number(tx.amount || 0),
      Status:
        tx.computed_status === 'paid'
          ? 'Pago'
          : tx.computed_status === 'overdue'
          ? 'Vencido'
          : tx.computed_status === 'waived'
          ? 'Isento'
          : 'Em Aberto',
      Observações: tx.notes || '',
    }))

    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, `Caixa_${year}_${month}`)
    XLSX.writeFile(wb, `Livro_Caixa_Prosperis_${year}_${month}.xlsx`)
  }

  const selectedMonthLabel =
    month === 'all'
      ? `Ano Completo (${year})`
      : `${MONTHS.find((m) => m.value === month)?.label || month} / ${year}`

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Filtros de Período (Estilo MK-Auth) */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-md">
                Livro-Caixa & Conciliação
              </span>
              <span className="text-xs font-bold text-gray-500">{selectedMonthLabel}</span>
            </div>
            <h1 className="text-xl font-extrabold text-gray-900 mt-1">Controle de Caixa por Mês e Ano</h1>
            <p className="text-xs text-gray-500">
              Acompanhe entradas confirmadas, recebimentos automáticos via Mercado Pago, inadimplência e fechamento mensal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Seletor de Ano */}
            <div className="inline-flex items-center bg-gray-100 rounded-xl p-1 border border-gray-200">
              <button
                type="button"
                onClick={() => setYear((y) => y - 1)}
                className="px-2.5 py-1.5 text-xs font-bold text-gray-700 hover:bg-white rounded-lg cursor-pointer"
              >
                &lt; {year - 1}
              </button>
              <span className="px-3.5 py-1.5 text-xs font-extrabold text-emerald-950 bg-white rounded-lg shadow-xs">
                {year}
              </span>
              <button
                type="button"
                onClick={() => setYear((y) => y + 1)}
                className="px-2.5 py-1.5 text-xs font-bold text-gray-700 hover:bg-white rounded-lg cursor-pointer"
              >
                {year + 1} &gt;
              </button>
            </div>

            {/* Regime de Apuração */}
            <select
              value={basis}
              onChange={(e) => setBasis(e.target.value as 'reference' | 'payment_date')}
              className="px-3 py-2 rounded-xl border border-gray-300 bg-gray-50 text-xs font-semibold text-gray-800 cursor-pointer"
            >
              <option value="reference">Por Mês de Competência (Carnê)</option>
              <option value="payment_date">Por Data Efetiva da Baixa</option>
            </select>

            <button
              type="button"
              onClick={handleExportExcel}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2 px-4 rounded-xl text-xs shadow-xs cursor-pointer"
            >
              Exportar Caixa (.XLSX)
            </button>
          </div>
        </div>

        {/* Barra de Seleção Rápida de Meses */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-gray-100">
          <button
            type="button"
            onClick={() => setMonth('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              month === 'all'
                ? 'bg-blue-950 text-white shadow-xs'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            TODOS ({year})
          </button>
          {MONTHS.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setMonth(m.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                month === m.value
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {m.short}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Cards de KPI do Caixa */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-6 rounded-2xl border border-emerald-200/80 shadow-sm">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
            Entradas em Caixa ({month === 'all' ? year : `${month}/${year}`})
          </p>
          <p className="text-3xl font-extrabold text-emerald-700 mt-2">
            R$ {Number(kpis.totalReceived || 0).toFixed(2)}
          </p>
          <p className="text-[11px] text-gray-500 mt-1.5">
            {Number(kpis.receivedCount || 0)} título(s) quitado(s) • MP Auto: R${' '}
            {Number(kpis.mpAutoReceived || 0).toFixed(2)}
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-900">
            A Receber (No Prazo)
          </p>
          <p className="text-3xl font-extrabold text-blue-950 mt-2">
            R$ {Number(kpis.totalOpen || 0).toFixed(2)}
          </p>
          <p className="text-[11px] text-gray-500 mt-1.5">
            {Number(kpis.openCount || 0)} parcela(s) em aberto
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-red-700">
            Vencido / Inadimplente
          </p>
          <p className="text-3xl font-extrabold text-red-600 mt-2">
            R$ {Number(kpis.totalOverdue || 0).toFixed(2)}
          </p>
          <p className="text-[11px] text-gray-500 mt-1.5">
            {Number(kpis.overdueCount || 0)} título(s) atrasado(s)
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500">
            Faturamento Previsto
          </p>
          <p className="text-3xl font-extrabold text-gray-900 mt-2">
            R$ {Number(kpis.expectedTotal || 0).toFixed(2)}
          </p>
          <p className="text-[11px] text-gray-500 mt-1.5">
            Soma de recebido + a receber no recorte
          </p>
        </div>
      </div>

      {/* Fechamento Anual Mês a Mês (Visão Rápida dos 12 Meses) */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-extrabold text-gray-900">
              Resumo Anual Mês a Mês — {year}
            </h2>
            <p className="text-xs text-gray-500">
              Clique em qualquer mês para filtrar os lançamentos detalhados abaixo.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {monthlySummary.map((ms: any) => {
            const mObj = MONTHS.find((m) => m.value === ms.month)
            const isSelected = month === ms.month
            const hasActivity = ms.received > 0 || ms.openAmount > 0 || ms.overdueAmount > 0
            return (
              <button
                key={ms.month}
                type="button"
                onClick={() => setMonth(ms.month)}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                    : hasActivity
                    ? 'border-gray-200 bg-white hover:border-emerald-400'
                    : 'border-gray-100 bg-gray-50/60 opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-xs font-extrabold text-gray-900">
                    {mObj?.short}/{String(year).slice(-2)}
                  </span>
                  {ms.overdueCount > 0 ? (
                    <span className="w-2 h-2 rounded-full bg-red-500" title="Possui vencidos" />
                  ) : ms.received > 0 ? (
                    <span className="w-2 h-2 rounded-full bg-emerald-500" title="Com entradas" />
                  ) : null}
                </div>
                <div className="text-xs font-extrabold text-emerald-700">
                  R$ {Number(ms.received).toFixed(2)}
                </div>
                <div className="text-[10px] text-gray-500 mt-0.5">
                  {ms.openAmount + ms.overdueAmount > 0
                    ? `Pendente: R$ ${(ms.openAmount + ms.overdueAmount).toFixed(2)}`
                    : ms.receivedCount > 0
                    ? `${ms.receivedCount} pago(s)`
                    : 'Sem movimento'}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Extrato / Livro-Caixa Detalhado */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-extrabold text-gray-900">
              Extrato de Movimentações ({filteredBySearch.length})
            </h2>
            <p className="text-xs text-gray-500">
              Listagem detalhada de mensalidades, baixas manuais e compensações Pix.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar loja, cliente ou CNPJ..."
              className="px-3.5 py-2 rounded-xl border border-gray-300 text-xs outline-none focus:border-emerald-700 w-56"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-300 bg-gray-50 text-xs font-semibold text-gray-800 cursor-pointer"
            >
              <option value="all">Todos os Status</option>
              <option value="paid">Pagos (Em Caixa)</option>
              <option value="open">Em Aberto</option>
              <option value="overdue">Vencidos</option>
              <option value="waived">Isentos / Teste Grátis</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-gray-500">Carregando movimentações do caixa...</div>
        ) : filteredBySearch.length === 0 ? (
          <div className="py-10 text-center text-xs text-gray-500">
            Nenhuma movimentação encontrada para o período ou filtro selecionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="bg-gray-100 text-gray-700 uppercase">
                <tr>
                  <th className="p-3">Competência</th>
                  <th className="p-3">Vencimento</th>
                  <th className="p-3">Data Baixa</th>
                  <th className="p-3">Cliente / Estabelecimento</th>
                  <th className="p-3">Plano</th>
                  <th className="p-3">Método</th>
                  <th className="p-3">Valor</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredBySearch.map((tx: any) => {
                  const isPaid = tx.computed_status === 'paid'
                  const isOverdue = tx.computed_status === 'overdue'
                  const isWaived = tx.computed_status === 'waived'
                  return (
                    <tr key={tx.id} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="p-3 font-extrabold text-gray-900">
                        {formatMonthRef(tx.reference_month)}
                      </td>
                      <td className="p-3">{formatDateBR(tx.due_date)}</td>
                      <td className="p-3 font-medium text-gray-800">
                        {tx.paid_at ? formatDateBR(tx.paid_at) : '-'}
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-gray-900">{tx.store_name}</div>
                        <div className="text-[11px] text-gray-500">
                          {tx.client_name} {tx.store_cnpj ? `• ${tx.store_cnpj}` : ''}
                        </div>
                        {tx.notes && (
                          <div className="text-[10px] text-blue-800 mt-0.5">{tx.notes}</div>
                        )}
                      </td>
                      <td className="p-3 font-semibold text-blue-950">{tx.plan_name}</td>
                      <td className="p-3">
                        {tx.mp_payment_id ? (
                          <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 font-semibold text-[11px]">
                            Pix (Mercado Pago)
                          </span>
                        ) : (
                          <span>{tx.payment_method || 'Pix'}</span>
                        )}
                      </td>
                      <td className="p-3 font-extrabold text-gray-900">
                        R$ {Number(tx.amount || 0).toFixed(2)}
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2.5 py-1 rounded-full font-semibold text-[11px] ${
                            isPaid
                              ? 'bg-emerald-50 text-emerald-700'
                              : isOverdue
                              ? 'bg-red-50 text-red-700'
                              : isWaived
                              ? 'bg-gray-100 text-gray-600'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isPaid
                            ? 'Pago'
                            : isOverdue
                            ? 'Vencido'
                            : isWaived
                            ? 'Isento'
                            : 'Em Aberto'}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {tx.user_id && (
                            <a
                              href={`/admin/users/${tx.user_id}/financeiro`}
                              className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold text-[11px]"
                            >
                              Carnê
                            </a>
                          )}
                          {!isPaid && !isWaived && (
                            <button
                              type="button"
                              disabled={actionLoadingId === tx.id}
                              onClick={() => handleTogglePaymentStatus(tx, 'paid')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-[11px] cursor-pointer"
                            >
                              {actionLoadingId === tx.id ? '...' : 'Dar Baixa'}
                            </button>
                          )}
                          {isPaid && (
                            <button
                              type="button"
                              disabled={actionLoadingId === tx.id}
                              onClick={() => handleTogglePaymentStatus(tx, 'open')}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[11px] cursor-pointer"
                            >
                              {actionLoadingId === tx.id ? '...' : 'Estornar'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
