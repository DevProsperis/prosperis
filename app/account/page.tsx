'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useRealtimeQuota } from '../../lib/useRealtimeQuota'
import { formatCEP, formatCNPJ, formatCPF, formatPhone } from '../../lib/masks'

function getBarColor(pct: number, defaultClass: string) {
  if (pct >= 100) return 'bg-red-600'
  if (pct >= 80) return 'bg-amber-500'
  return defaultClass
}

export default function AccountPage() {
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [cepLoading, setCepLoading] = useState(false)
  const numberRef = useRef<HTMLInputElement>(null)

  const [planInfo, setPlanInfo] = useState<any>(null)
  const [usageInfo, setUsageInfo] = useState<any>(null)
  const [storeId, setStoreId] = useState<string>('')

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    cpf: '',
    phone: '',
    store: {
      id: '',
      name: '',
      cnpj: '',
      phone_whatsapp: '',
      zip_code: '',
      street: '',
      street_number: '',
      neighborhood: '',
      city: '',
      state_uf: '',
    },
  })

  useEffect(() => {
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        window.location.href = '/'
        return
      }
      setToken(session.access_token)

      const res = await fetch(`/api/account?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (res.ok) {
        const json = await res.json()
        setPlanInfo(json.plan)
        setUsageInfo(json.usage)
        if (json.store?.id) setStoreId(json.store.id)
        setForm({
          full_name: json.user?.full_name || '',
          email: json.user?.email || '',
          cpf: formatCPF(json.profile?.cpf || ''),
          phone: formatPhone(json.profile?.phone || ''),
          store: {
            id: json.store?.id || '',
            name: json.store?.name || '',
            cnpj: formatCNPJ(json.store?.cnpj || ''),
            phone_whatsapp: formatPhone(json.store?.phone_whatsapp || ''),
            zip_code: formatCEP(json.store?.zip_code || ''),
            street: json.store?.street || '',
            street_number: json.store?.street_number || '',
            neighborhood: json.store?.neighborhood || '',
            city: json.store?.city || '',
            state_uf: (json.store?.state_uf || '').toUpperCase(),
          },
        })
      }
      setLoading(false)
    }
    load()
  }, [])

  const handleCepChange = async (raw: string) => {
    const formatted = formatCEP(raw)
    setForm((prev) => ({ ...prev, store: { ...prev.store, zip_code: formatted } }))
    const digits = raw.replace(/\D/g, '')
    if (digits.length === 8) {
      setCepLoading(true)
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
        const addr = await res.json()
        if (!addr.erro) {
          setForm((prev) => ({
            ...prev,
            store: {
              ...prev.store,
              street: addr.logradouro || prev.store.street,
              neighborhood: addr.bairro || prev.store.neighborhood,
              city: addr.localidade || prev.store.city,
              state_uf: (addr.uf || prev.store.state_uf).toUpperCase(),
            },
          }))
          setTimeout(() => numberRef.current?.focus(), 50)
        }
      } finally {
        setCepLoading(false)
      }
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const res = await fetch('/api/account', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(form),
    })
    const json = await res.json()
    if (!res.ok) alert(`Erro: ${json.error}`)
    else alert('Dados da conta e do estabelecimento salvos com sucesso!')
    setSaving(false)
  }

  if (loading) {
    return (
      <main className="min-h-screen flex justify-center items-center text-emerald-900 font-semibold text-sm">
        A carregar dados da conta...
      </main>
    )
  }

  const liveQuota = useRealtimeQuota(token || null, storeId || null)
  const activePlan = liveQuota.plan || planInfo
  const activeUsage = liveQuota.usage || usageInfo
  const simMonth = Number(activeUsage?.simulations_month || 0)
  const aiMonth = Number(activeUsage?.ai_queries_month || 0)
  const simPct = activePlan?.isUnlimitedSimulations
    ? 0
    : Math.min(100, Math.round((simMonth / (activePlan?.max_simulations || 4)) * 100))
  const aiPct = activePlan?.isUnlimitedAi
    ? 0
    : Math.min(100, Math.round((aiMonth / (activePlan?.max_ai_queries || 30)) * 100))

  return (
    <main className="min-h-screen bg-[#F8F9FA] p-6 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex justify-between items-center">
          <div>
            <h1 className="text-xl font-extrabold text-emerald-900">Minha Conta e Consumo do Plano</h1>
            <p className="text-xs text-gray-500 mt-1">
              Acompanhe o uso mensal dos recursos do seu plano e mantenha os dados da sua loja atualizados.
            </p>
          </div>
          <a
            href="/"
            className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs"
          >
            Voltar ao Dashboard
          </a>
        </header>

        {activePlan && activeUsage && (
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-gray-100">
              <div>
                <span className="text-gray-400 font-bold uppercase text-[10px]">Plano Contratado</span>
                <div className="flex items-center gap-2.5 mt-0.5">
                  <p className="text-xl font-extrabold text-emerald-900">{activePlan.name}</p>
                  <span className="text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    {activePlan.isUnlimitedProducts
                      ? 'Produtos ilimitados/simulação'
                      : `Até ${activePlan.max_products} produtos por simulação`}
                  </span>
                </div>
              </div>
              <span className="text-[11px] text-gray-500">
                Renovação das cotas mensais no dia 1º de cada mês
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-gray-50/80 rounded-xl p-4 border border-gray-200/70">
                <div className="flex justify-between items-center text-xs font-semibold mb-2">
                  <span className="text-gray-700">Simulações no Mês</span>
                  <span className="font-extrabold text-gray-900">
                    {activePlan.isUnlimitedSimulations
                      ? `${simMonth} realizadas (Ilimitado)`
                      : `${simMonth} / ${activePlan.max_simulations} (${simPct}%)`}
                  </span>
                </div>
                <div className="w-full bg-gray-200 h-2.5 rounded-full overflow-hidden">
                  <div
                    className={`${activePlan.isUnlimitedSimulations ? 'bg-emerald-600' : getBarColor(simPct, 'bg-emerald-600')} h-full rounded-full transition-all`}
                    style={{ width: activePlan.isUnlimitedSimulations ? '100%' : `${simPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-gray-500 mt-2">
                  {activePlan.isUnlimitedSimulations
                    ? 'Seu plano permite gerar quantas simulações precisar.'
                    : `Restam ${Math.max(0, Number(activePlan.max_simulations) - simMonth)} simulações neste mês.`}
                </p>
              </div>

              <div className="bg-gray-50/80 rounded-xl p-4 border border-gray-200/70">
                <div className="flex justify-between items-center text-xs font-semibold mb-2">
                  <span className="text-gray-700">Consultas no Assistente IA (Mês)</span>
                  <span className="font-extrabold text-gray-900">
                    {activePlan.isUnlimitedAi
                      ? `${aiMonth} realizadas (Ilimitado)`
                      : `${aiMonth} / ${activePlan.max_ai_queries} (${aiPct}%)`}
                  </span>
                </div>
                <div className="w-full bg-gray-200 h-2.5 rounded-full overflow-hidden">
                  <div
                    className={`${activePlan.isUnlimitedAi ? 'bg-blue-800' : getBarColor(aiPct, 'bg-blue-800')} h-full rounded-full transition-all`}
                    style={{ width: activePlan.isUnlimitedAi ? '100%' : `${aiPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-gray-500 mt-2">
                  {activePlan.isUnlimitedAi
                    ? 'Consultas ilimitadas no copiloto de compras.'
                    : `Restam ${Math.max(0, Number(activePlan.max_ai_queries) - aiMonth)} perguntas neste mês.`}
                </p>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSave} className="bg-white rounded-2xl shadow-sm p-6 md:p-8 border border-gray-100 space-y-6 text-xs">
          <div>
            <h2 className="text-sm font-extrabold text-gray-900 mb-4">Dados do Responsável</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Nome Completo</label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">E-mail de Acesso</label>
                <input
                  type="email"
                  disabled
                  value={form.email}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-500"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">CPF</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.cpf}
                  onChange={(e) => setForm({ ...form, cpf: formatCPF(e.target.value) })}
                  placeholder="000.000.000-00"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">Telefone Pessoal</label>
                <input
                  type="text"
                  inputMode="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })}
                  placeholder="(51) 99999-9999"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>
          </div>

          <hr className="border-gray-100" />

          <div>
            <h2 className="text-sm font-extrabold text-gray-900 mb-4">Dados da Loja e Endereço</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div className="md:col-span-2">
                <label className="font-bold text-gray-700 block mb-1">Nome Fantasia / Razão Social</label>
                <input
                  type="text"
                  required
                  value={form.store.name}
                  onChange={(e) => setForm({ ...form, store: { ...form.store, name: e.target.value } })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">CNPJ</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={form.store.cnpj}
                  onChange={(e) => setForm({ ...form, store: { ...form.store, cnpj: formatCNPJ(e.target.value) } })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-4 mb-4">
              <div>
                <label className="font-bold text-gray-700 block mb-1">
                  CEP {cepLoading && <span className="text-emerald-700 font-normal">(buscando...)</span>}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.store.zip_code}
                  onChange={(e) => handleCepChange(e.target.value)}
                  placeholder="00000-000"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div className="md:col-span-3">
                <label className="font-bold text-gray-700 block mb-1">Rua / Logradouro</label>
                <input
                  type="text"
                  value={form.store.street}
                  onChange={(e) => setForm({ ...form, store: { ...form.store, street: e.target.value } })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">Número</label>
                <input
                  ref={numberRef}
                  type="text"
                  value={form.store.street_number}
                  onChange={(e) => setForm({ ...form, store: { ...form.store, street_number: e.target.value } })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">Bairro</label>
                <input
                  type="text"
                  value={form.store.neighborhood}
                  onChange={(e) => setForm({ ...form, store: { ...form.store, neighborhood: e.target.value } })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="md:col-span-2">
                <label className="font-bold text-gray-700 block mb-1">Cidade</label>
                <input
                  type="text"
                  required
                  value={form.store.city}
                  onChange={(e) => setForm({ ...form, store: { ...form.store, city: e.target.value } })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">UF</label>
                <input
                  type="text"
                  maxLength={2}
                  value={form.store.state_uf}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      store: { ...form.store, state_uf: e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase() },
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">WhatsApp Comercial</label>
                <input
                  type="text"
                  inputMode="tel"
                  value={form.store.phone_whatsapp}
                  onChange={(e) =>
                    setForm({ ...form, store: { ...form.store, phone_whatsapp: formatPhone(e.target.value) } })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-6 rounded-xl text-xs shadow-sm cursor-pointer"
            >
              {saving ? 'A guardar...' : 'Salvar Alterações'}
            </button>
          </div>
        </form>
      </div>
    </main>
  )
}
