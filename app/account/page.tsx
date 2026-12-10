'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { formatCEP, formatCNPJ, formatCPF, formatPhone } from '../../lib/masks'

export default function AccountPage() {
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [cepLoading, setCepLoading] = useState(false)
  const numberRef = useRef<HTMLInputElement>(null)

  const [planInfo, setPlanInfo] = useState<any>(null)
  const [usageInfo, setUsageInfo] = useState<any>(null)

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

  return (
    <main className="min-h-screen p-6 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 flex justify-between items-center">
          <div>
            <h1 className="text-xl font-extrabold text-emerald-900">Minha Conta e Estabelecimento</h1>
            <p className="text-xs text-gray-500 mt-1">
              Mantenha os dados cadastrais e o endereço da sua loja atualizados.
            </p>
          </div>
          <a
            href="/"
            className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2 px-4 rounded-xl text-xs"
          >
            Voltar ao Dashboard
          </a>
        </header>

        {planInfo && usageInfo && (
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <span className="text-gray-400 font-bold uppercase text-[10px]">Plano Atual</span>
              <p className="text-base font-extrabold text-emerald-900 mt-1">{planInfo.name}</p>
            </div>
            <div>
              <span className="text-gray-400 font-bold uppercase text-[10px]">Produtos no Plano</span>
              <p className="text-base font-extrabold text-gray-900 mt-1">
                {usageInfo.products} / {planInfo.max_products} SKUs
              </p>
            </div>
            <div>
              <span className="text-gray-400 font-bold uppercase text-[10px]">Simulações no Plano</span>
              <p className="text-base font-extrabold text-gray-900 mt-1">
                {usageInfo.simulations} / {planInfo.max_simulations} análises
              </p>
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
