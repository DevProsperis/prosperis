'use client'

import { ProsperisLogo } from '../../components/ProsperisLogo'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { formatCEP, formatCNPJ, formatCPF, formatPhone } from '../../lib/masks'
import { useRealtimeQuota } from '../../lib/useRealtimeQuota'

function getBarColor(pct: number, defaultClass: string) {
  if (pct >= 100) return 'bg-red-600'
  if (pct >= 80) return 'bg-amber-500'
  return defaultClass
}

const PLAN_CATALOG = [
  {
    name: 'Basic',
    price: 49.9,
    subtitle: 'Para lojas de bairro e compras semanais',
    features: ['4 simulações por mês', 'Até 150 produtos por simulação', '30 consultas/mês no Assistente IA'],
  },
  {
    name: 'Pro',
    price: 59.9,
    subtitle: 'Para agropecuárias e pet shops em crescimento',
    badge: 'Mais Escolhido',
    features: ['20 simulações por mês', 'Até 500 produtos por simulação', '90 consultas/mês no Assistente IA'],
  },
  {
    name: 'Avançado',
    price: 69.9,
    subtitle: 'Para operações de alto giro sem limites',
    features: ['Simulações ilimitadas no mês', 'Produtos ilimitados por simulação', 'Consultas ilimitadas no Assistente IA'],
  },
]

export default function AccountPage() {
  const [token, setToken] = useState('')
  const [storeId, setStoreId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [upgradingPlan, setUpgradingPlan] = useState<string | null>(null)
  const [cepLoading, setCepLoading] = useState(false)
  const numberRef = useRef<HTMLInputElement>(null)

  const [planInfo, setPlanInfo] = useState<any>(null)
  const [subInfo, setSubInfo] = useState<any>(null)
  const [usageInfo, setUsageInfo] = useState<any>(null)

  const liveQuota = useRealtimeQuota(token || null, storeId || null)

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
        setSubInfo(json.subscription || null)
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

  const handleChangePlan = async (targetPlanName: string, targetPrice: number) => {
    if (!token) return
    const currentName = (liveQuota.plan || planInfo)?.name || 'Basic'
    if (currentName.toLowerCase() === targetPlanName.toLowerCase()) return

    const currentPrice = Number((liveQuota.plan || planInfo)?.price || 49.9)
    const isUp = targetPrice > currentPrice
    const confirmMsg = isUp
      ? `Confirmar UPGRADE imediato para o plano ${targetPlanName} (R$ ${targetPrice.toFixed(2).replace('.', ',')}/mês)?\n\n• Os novos limites são liberados agora.\n• Na próxima mensalidade (referente ao uso deste mês), será cobrado apenas o valor proporcional aos dias utilizados em cada plano.`
      : `Confirmar REDUÇÃO para o plano ${targetPlanName} (R$ ${targetPrice.toFixed(2).replace('.', ',')}/mês)?\n\n• Você continua usando seu plano atual até o fim deste mês (com cobrança cheia referente ao uso atual).\n• O plano ${targetPlanName} entra em vigor automaticamente no dia 1º do mês seguinte.`

    if (!confirm(confirmMsg)) {
      return
    }

    setUpgradingPlan(targetPlanName)
    try {
      const res = await fetch('/api/account/upgrade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ planName: targetPlanName }),
      })
      const json = await res.json()
      if (!res.ok) {
        alert(json.error || 'Não foi possível alterar o plano.')
      } else {
        if (json.plan) setPlanInfo(json.plan)
        if (json.mode === "scheduled_downgrade") {
          setSubInfo((prev: any) => ({
            ...(prev || {}),
            scheduled_plan_name: json.scheduledPlan,
            scheduled_effective_at: new Date().toISOString(),
          }))
        } else {
          setSubInfo((prev: any) => ({ ...(prev || {}), scheduled_plan_name: null, scheduled_effective_at: null }))
        }
        await liveQuota.refresh()
        window.dispatchEvent(new Event('prosperis:quota-updated'))
        alert(json.message || `Plano alterado para ${targetPlanName}!`)
      }
    } finally {
      setUpgradingPlan(null)
    }
  }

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

  const activePlan = liveQuota.plan || planInfo
  const activeUsage = liveQuota.usage || usageInfo

  const simMonth = Number(activeUsage?.simulations_month || 0)
  const aiMonth = Number(activeUsage?.ai_queries_month || 0)
  const simPct = activePlan?.isUnlimitedSimulations
    ? 100
    : Math.min(100, Math.round((simMonth / (activePlan?.max_simulations || 4)) * 100))
  const aiPct = activePlan?.isUnlimitedAi
    ? 100
    : Math.min(100, Math.round((aiMonth / (activePlan?.max_ai_queries || 30)) * 100))

  return (
    <main className="min-h-screen bg-[#F8F9FA] p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex justify-between items-center">
          <div>
            <h1 className="text-xl font-extrabold text-emerald-900">Minha Conta, Plano e Consumo</h1>
            <p className="text-xs text-gray-500 mt-1">
              Acompanhe o uso mensal dos recursos em tempo real, altere seu plano ou atualize os dados da loja.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <a
              href="/pagamentos"
              className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold py-2 px-4 rounded-xl text-xs"
            >
              Pagamentos
            </a>
            <a
              href="/"
              className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs"
            >
              Voltar ao Dashboard
            </a>
          </div>
        </header>

        {/* Mostradores em Tempo Real */}
        {activePlan && activeUsage && (
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-gray-100">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-gray-400 font-bold uppercase text-[10px]">Plano Contratado</span>
                </div>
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
                    className={`${activePlan.isUnlimitedSimulations ? 'bg-emerald-600' : getBarColor(simPct, 'bg-emerald-600')} h-full rounded-full transition-all duration-300`}
                    style={{ width: `${simPct}%` }}
                  />
                </div>
                <div className="flex justify-between items-center text-[11px] mt-2">
                  <span className="text-gray-500">Utilizado: <strong className="text-gray-800">{simMonth}</strong></span>
                  <span className="font-bold text-emerald-700">
                    {activePlan.isUnlimitedSimulations
                      ? 'Disponível: Ilimitado'
                      : `Disponível: ${Math.max(0, Number(activePlan.max_simulations) - simMonth)}`}
                  </span>
                </div>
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
                    className={`${activePlan.isUnlimitedAi ? 'bg-blue-800' : getBarColor(aiPct, 'bg-blue-800')} h-full rounded-full transition-all duration-300`}
                    style={{ width: `${aiPct}%` }}
                  />
                </div>
                <div className="flex justify-between items-center text-[11px] mt-2">
                  <span className="text-gray-500">Utilizado: <strong className="text-gray-800">{aiMonth}</strong></span>
                  <span className="font-bold text-blue-900">
                    {activePlan.isUnlimitedAi
                      ? 'Disponível: Ilimitado'
                      : `Disponível: ${Math.max(0, Number(activePlan.max_ai_queries) - aiMonth)}`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Seletor Self-Service de Planos */}
        <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
          <div className="mb-5">
            <h2 className="text-base font-extrabold text-gray-900">Alterar ou Aumentar Plano</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Escolha o plano ideal para o volume de compras da sua loja. O upgrade libera os novos limites na hora.
            </p>
          </div>

          {subInfo?.scheduled_plan_name && (
            <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold">
                  Mudança de plano agendada para o próximo mês: <strong>{subInfo.scheduled_plan_name}</strong>
                </p>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Seu plano atual continua ativo até o último dia deste mês (com mensalidade cheia referente ao mês utilizado). A redução entra em vigor automaticamente no dia 1º do mês seguinte.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/account/upgrade", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ action: "cancel_scheduled" }),
                  })
                  const j = await res.json()
                  if (res.ok) {
                    setSubInfo((prev: any) => ({ ...(prev || {}), scheduled_plan_name: null, scheduled_effective_at: null }))
                    alert(j.message)
                  }
                }}
                className="bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold py-2 px-3.5 rounded-xl text-xs shrink-0 cursor-pointer"
              >
                Cancelar Agendamento
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {PLAN_CATALOG.map((item) => {
              const isCurrent = (activePlan?.name || 'Basic').toLowerCase() === item.name.toLowerCase()
              const isUpgrade = item.price > Number(activePlan?.price || 49.9)
              return (
                <div
                  key={item.name}
                  className={`rounded-2xl p-5 border flex flex-col justify-between relative ${
                    isCurrent
                      ? 'border-2 border-emerald-600 bg-emerald-50/20'
                      : 'border-gray-200 bg-white'
                  }`}
                >
                  {item.badge && !isCurrent && (
                    <span className="absolute -top-2.5 right-4 bg-blue-950 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                      {item.badge}
                    </span>
                  )}
                  {isCurrent && (
                    <span className="absolute -top-2.5 right-4 bg-emerald-600 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                      Plano Atual
                    </span>
                  )}

                  <div>
                    <h3 className="text-base font-extrabold text-gray-900">{item.name}</h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">{item.subtitle}</p>
                    <div className="mt-3 flex items-baseline gap-1">
                      <span className="text-2xl font-extrabold text-emerald-900">
                        R$ {item.price.toFixed(2).replace('.', ',')}
                      </span>
                      <span className="text-xs text-gray-400">/mês</span>
                    </div>

                    <ul className="mt-4 space-y-1.5 text-xs text-gray-700 font-medium">
                      {item.features.map((f) => (
                        <li key={f}>✓ {f}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 pt-3 border-t border-gray-100">
                    {isCurrent ? (
                      <button
                        type="button"
                        disabled
                        className="w-full py-2.5 px-4 rounded-xl bg-emerald-100 text-emerald-900 font-bold text-xs cursor-default"
                      >
                        Ativo no Momento
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(upgradingPlan)}
                        onClick={() => handleChangePlan(item.name, item.price)}
                        className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs cursor-pointer transition-all ${
                          isUpgrade
                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm'
                            : 'bg-gray-100 hover:bg-gray-200 text-gray-800'
                        }`}
                      >
                        {upgradingPlan === item.name
                          ? 'A atualizar...'
                          : isUpgrade
                          ? `Fazer Upgrade para ${item.name}`
                          : `Mudar para ${item.name}`}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Formulário de Dados Cadastrais */}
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
