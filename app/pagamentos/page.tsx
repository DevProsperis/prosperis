'use client'

import { ProsperisLogo } from '../../components/ProsperisLogo'

import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('T')[0].split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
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

export default function PagamentosPage() {
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [store, setStore] = useState<any>(null)
  const [plan, setPlan] = useState<any>(null)
  const [invoices, setInvoices] = useState<any[]>([])

  // Modal Pix
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null)
  const [pixLoading, setPixLoading] = useState(false)
  const [pixQrDataUrl, setPixQrDataUrl] = useState('')
  const [pixCopyPaste, setPixCopyPaste] = useState('')
  const [pixTicketUrl, setPixTicketUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [checkingStatus, setCheckingStatus] = useState(false)

  const loadData = async (accessToken: string) => {
    const res = await fetch(`/api/account?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (res.ok) {
      const json = await res.json()
      setStore(json.store || null)
      setPlan(json.plan || null)
      setInvoices(json.invoices || [])
    }
  }

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        window.location.href = '/'
        return
      }
      setToken(session.access_token)
      await loadData(session.access_token)
      setLoading(false)
    }
    init()
  }, [])

  const openPixModal = async (invoice: any) => {
    if (!token) return
    setSelectedInvoice(invoice)
    setPixLoading(true)
    setPixQrDataUrl('')
    setPixCopyPaste('')
    setPixTicketUrl('')
    setCopied(false)

    try {
      const res = await fetch('/api/billing/pix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'create_or_get', invoice_id: invoice.id }),
      })
      const json = await res.json()
      if (!res.ok) {
        alert(json.error || 'Erro ao gerar cobrança Pix.')
        setSelectedInvoice(null)
      } else if (json.alreadyPaid) {
        alert('Esta mensalidade já consta como paga!')
        await loadData(token)
        setSelectedInvoice(null)
      } else {
        setPixCopyPaste(json.qr_code || '')
        setPixTicketUrl(json.ticket_url || '')
        if (json.qr_code_base64) {
          setPixQrDataUrl(`data:image/png;base64,${json.qr_code_base64}`)
        } else if (json.qr_code_data_url) {
          setPixQrDataUrl(json.qr_code_data_url)
        }
      }
    } finally {
      setPixLoading(false)
    }
  }

  const checkPixConfirmation = async () => {
    if (!token || !selectedInvoice) return
    setCheckingStatus(true)
    try {
      const res = await fetch('/api/billing/pix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'check_status', invoice_id: selectedInvoice.id }),
      })
      const json = await res.json()
      if (json.paid) {
        alert('Pagamento confirmado com sucesso!')
        await loadData(token)
        setSelectedInvoice(null)
      } else {
        alert('Pagamento ainda em processamento. Aguarde alguns segundos após concluir no app do seu banco.')
      }
    } finally {
      setCheckingStatus(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex justify-center items-center text-emerald-900 font-semibold text-sm">
        A carregar mensalidades e pagamentos...
      </main>
    )
  }

  const todayStr = new Date().toISOString().split('T')[0]
  const openInvoices = invoices.filter((i) => i.status === 'open')
  const releasedInvoices = openInvoices.filter((i) => i.due_date && todayStr >= String(i.due_date).split('T')[0])
  const upcomingInvoices = openInvoices.filter((i) => !i.due_date || todayStr < String(i.due_date).split('T')[0])

  return (
    <main className="min-h-screen bg-[#F8F9FA] p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-xl font-extrabold text-emerald-900">Pagamentos e Mensalidades</h1>
            <p className="text-xs text-gray-500 mt-1">
              {store?.name} • Plano Atual: <strong className="text-gray-800">{plan?.name || 'Basic'}</strong> • 7 dias grátis no 1º cadastro, seguidos de cobrança proporcional do mês corrente e renovação todo dia 01.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <a
              href="/account"
              className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold py-2 px-4 rounded-xl text-xs"
            >
              Alterar Plano
            </a>
            <a
              href="/"
              className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs"
            >
              Voltar ao Dashboard
            </a>
          </div>
        </header>

        {/* Mensalidades Liberadas para Pagamento (a partir do dia 10) */}
        {releasedInvoices.map((inv) => {
          const graceLimitStr = addDaysToDateStr(inv.due_date, 5)
          const isPastGrace = todayStr > graceLimitStr
          return (
            <div
              key={inv.id}
              className={`rounded-2xl p-5 border shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 ${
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
                    Referência {formatMonthBR(inv.reference_month)} • Plano {inv.plan_name} • R${' '}
                    {Number(inv.amount || 0).toFixed(2)}
                  </span>
                </div>

                <p className="text-xs leading-relaxed">
                  Sua mensalidade (vencimento em{' '}
                  <span className="font-bold">{formatDateBR(inv.due_date)}</span>) está{' '}
                  <span className="font-bold">disponível para pagamento referente ao ciclo vigente</span>{' '}
                  (prazo limite até <span className="font-bold">{formatDateBR(graceLimitStr)}</span>).
                  {inv.notes ? ` (${inv.notes})` : ''}
                </p>
              </div>

              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() => openPixModal(inv)}
                  className="bg-emerald-800 hover:bg-emerald-900 text-white font-bold py-2.5 px-5 rounded-xl text-xs shadow-sm cursor-pointer"
                >
                  Pagar via Pix
                </button>
              </div>
            </div>
          )
        })}

        {/* Próximas Mensalidades (Ciclo em Andamento - Aguardando Dia 10) */}
        {upcomingInvoices.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 space-y-3">
            <h2 className="text-sm font-extrabold text-gray-900">Ciclo Atual em Utilização (Próximos Ciclos Mensais (Vencimento Dia 01))</h2>
            <p className="text-xs text-gray-500">
              Como a cobrança é referente ao mês utilizado, o pagamento via Pix desta mensalidade será liberado automaticamente na data de vencimento (dia 01 de cada mês).
            </p>
            <div className="divide-y divide-gray-100 border border-gray-200/80 rounded-xl overflow-hidden">
              {upcomingInvoices.map((inv) => (
                <div key={inv.id} className="p-4 bg-gray-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-gray-900">
                      Referência {formatMonthBR(inv.reference_month)} • {inv.plan_name}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">
                      Liberação para pagamento em: <strong className="text-gray-800">{formatDateBR(inv.due_date)}</strong> (carência até {formatDateBR(addDaysToDateStr(inv.due_date, 5))})
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-extrabold text-emerald-900">
                      R$ {Number(inv.amount || 0).toFixed(2)}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                      Libera em {formatDateBR(inv.due_date)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Histórico Geral de Faturas */}
        <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
          <h2 className="text-sm font-extrabold text-gray-900 mb-4">Histórico Completo de Mensalidades</h2>
          {invoices.length === 0 ? (
            <p className="text-xs text-gray-500">Nenhuma mensalidade registrada até o momento.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-gray-500 uppercase text-[10px]">
                    <th className="py-2.5 px-3">Referência</th>
                    <th className="py-2.5 px-3">Plano</th>
                    <th className="py-2.5 px-3">Vencimento (Liberação)</th>
                    <th className="py-2.5 px-3">Valor</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invoices.map((inv) => {
                    const isReleased = inv.status === 'open' && inv.due_date && todayStr >= String(inv.due_date).split('T')[0]
                    return (
                      <tr key={inv.id} className="hover:bg-gray-50/70">
                        <td className="py-3 px-3 font-bold text-gray-900">{formatMonthBR(inv.reference_month)}</td>
                        <td className="py-3 px-3 text-gray-700">{inv.plan_name}</td>
                        <td className="py-3 px-3 text-gray-700">{formatDateBR(inv.due_date)}</td>
                        <td className="py-3 px-3 font-extrabold text-gray-900">R$ {Number(inv.amount || 0).toFixed(2)}</td>
                        <td className="py-3 px-3">
                          {inv.status === 'paid' && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Pago {inv.paid_at ? `em ${formatDateBR(inv.paid_at)}` : ''}
                            </span>
                          )}
                          {inv.status === 'exempt' && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-700">
                              Isento (Período Gratuito)
                            </span>
                          )}
                          {inv.status === 'open' && isReleased && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                              Liberada para Pagamento
                            </span>
                          )}
                          {inv.status === 'open' && !isReleased && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-800">
                              Aguardando dia 01
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {isReleased ? (
                            <button
                              type="button"
                              onClick={() => openPixModal(inv)}
                              className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-1.5 px-3 rounded-lg text-[11px] cursor-pointer"
                            >
                              Pagar via Pix
                            </button>
                          ) : (
                            <span className="text-[11px] text-gray-400">—</span>
                          )}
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

      {/* Modal Pix */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-gray-900">Pagamento via Pix</h3>
                <p className="text-[11px] text-gray-500">
                  Referência {formatMonthBR(selectedInvoice.reference_month)} • R$ {Number(selectedInvoice.amount || 0).toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="text-gray-400 hover:text-gray-700 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {pixLoading ? (
              <div className="py-10 text-center text-emerald-800 font-semibold">
                Gerando QR Code Pix no Mercado Pago...
              </div>
            ) : (
              <div className="space-y-4 text-center">
                {pixQrDataUrl && (
                  <img
                    src={pixQrDataUrl}
                    alt="QR Code Pix"
                    className="w-48 h-48 mx-auto border border-gray-200 rounded-xl p-2"
                  />
                )}

                {pixCopyPaste && (
                  <div className="text-left space-y-1.5">
                    <label className="font-bold text-gray-700 block">Pix Copia e Cola:</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={pixCopyPaste}
                        className="flex-1 px-3 py-2 rounded-xl border border-gray-300 bg-gray-50 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(pixCopyPaste)
                          setCopied(true)
                        }}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-3 py-2 rounded-xl text-[11px] cursor-pointer"
                      >
                        {copied ? 'Copiado!' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                )}

                {pixTicketUrl && (
                  <a
                    href={pixTicketUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-emerald-700 font-bold underline text-[11px]"
                  >
                    Abrir comprovante / link externo Mercado Pago
                  </a>
                )}

                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={checkingStatus}
                    onClick={checkPixConfirmation}
                    className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-2.5 px-4 rounded-xl cursor-pointer"
                  >
                    {checkingStatus ? 'Verificando...' : 'Já paguei • Verificar Confirmação'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
