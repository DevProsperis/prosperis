'use client'

import { useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { formatCPF, formatCNPJ, formatPhone, formatCEP } from '../../../../../lib/masks'

export default function UserTecnicaPage() {
  const params = useParams()
  const userId = params.id as string
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [cepLoading, setCepLoading] = useState(false)
  const [cepMessage, setCepMessage] = useState('')
  const numberInputRef = useRef<HTMLInputElement>(null)

  const [profileForm, setProfileForm] = useState({
    full_name: '',
    cpf: '',
    email: '',
    phone: '',
    notes: '',
    role: 'admin',
    status: 'active',
  })

  const [storeForm, setStoreForm] = useState({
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
    due_day: 10,
    notes: '',
  })

  const [newPassword, setNewPassword] = useState('')

  const getPass = () => sessionStorage.getItem('prosperis_admin_pass') || ''

  const load = async () => {
    setLoading(true)
    const res = await fetch(`/api/admin/users/${userId}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'x-admin-password': getPass() },
    })
    const json = await res.json()
    if (res.ok) {
      setData(json)
      setProfileForm({
        full_name: json.user.full_name || '',
        cpf: formatCPF(json.user.cpf || ''),
        email: json.user.email || '',
        phone: formatPhone(json.user.phone || ''),
        notes: json.user.notes || '',
        role: json.user.role || 'admin',
        status: json.user.status || 'active',
      })
      setStoreForm({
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
        due_day: Number(json.store?.due_day || 10),
        notes: json.store?.notes || '',
      })
    }
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [userId])

  const fetchAddressByCep = async (digits: string) => {
    setCepLoading(true)
    setCepMessage('')
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
      const addr = await res.json()
      if (addr.erro) {
        setCepMessage('CEP não encontrado.')
      } else {
        setStoreForm((prev) => ({
          ...prev,
          street: addr.logradouro || prev.street,
          neighborhood: addr.bairro || prev.neighborhood,
          city: addr.localidade || prev.city,
          state_uf: (addr.uf || prev.state_uf).toUpperCase(),
        }))
        setCepMessage('Endereço preenchido automaticamente.')
        setTimeout(() => {
          numberInputRef.current?.focus()
        }, 50)
      }
    } catch {
      setCepMessage('Não foi possível consultar o CEP agora.')
    } finally {
      setCepLoading(false)
    }
  }

  const handleCepChange = (raw: string) => {
    const formatted = formatCEP(raw)
    setStoreForm((prev) => ({ ...prev, zip_code: formatted }))
    const digits = raw.replace(/\D/g, '')
    if (digits.length === 8) {
      fetchAddressByCep(digits)
    } else {
      setCepMessage('')
    }
  }

  const handleSaveTechnical = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: 'update_profile',
        ...profileForm,
        store: storeForm,
      }),
    })

    const json = await res.json()
    if (!res.ok) {
      alert(`Erro: ${json.error}`)
    } else {
      alert('Todos os dados do cliente e do estabelecimento foram salvos!')
      await load()
    }
    setSaving(false)
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: 'reset_password',
        new_password: newPassword,
      }),
    })

    const json = await res.json()
    if (!res.ok) alert(`Erro: ${json.error}`)
    else {
      alert('Senha alterada com sucesso!')
      setNewPassword('')
    }
    setSaving(false)
  }

  const handleSendResetEmail = async () => {
    setSaving(true)
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({ action: 'send_reset_email' }),
    })
    const json = await res.json()
    alert(res.ok ? json.message : `Erro: ${json.error}`)
    setSaving(false)
  }

  const handleDeleteAccount = async () => {
    if (!confirm('ATENÇÃO: Esta ação excluirá permanentemente a conta do usuário e todos os seus dados. Continuar?')) return
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'DELETE',
      headers: { 'x-admin-password': getPass() },
    })
    if (res.ok) {
      window.location.href = '/admin/users'
    } else {
      const json = await res.json()
      alert(`Erro: ${json.error}`)
    }
  }

  if (loading) return <div className="p-8 text-center text-xs text-gray-500">A carregar cadastro completo...</div>

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveTechnical} className="space-y-6 text-xs">
        {/* Bloco 1: Dados Pessoais e Acesso */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="text-base font-bold text-gray-900">1. Dados Pessoais e Credenciais de Acesso</h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Nome Completo do Cliente</label>
              <input
                type="text"
                required
                value={profileForm.full_name}
                onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">CPF</label>
              <input
                type="text"
                inputMode="numeric"
                value={profileForm.cpf}
                onChange={(e) => setProfileForm({ ...profileForm, cpf: formatCPF(e.target.value) })}
                placeholder="000.000.000-00"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Telefone / Celular Pessoal</label>
              <input
                type="text"
                inputMode="tel"
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: formatPhone(e.target.value) })}
                placeholder="(51) 99999-9999"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-gray-700 block mb-1">E-mail de Login</label>
              <input
                type="email"
                required
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Nível de Permissão (Role)</label>
              <select
                value={profileForm.role}
                onChange={(e) => setProfileForm({ ...profileForm, role: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white"
              >
                <option value="admin">Lojista Administrador (admin)</option>
                <option value="manager">Gerente Operacional (manager)</option>
                <option value="super_admin">Admin Master (super_admin)</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Status de Acesso</label>
              <select
                value={profileForm.status}
                onChange={(e) => setProfileForm({ ...profileForm, status: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white"
              >
                <option value="active">Ativo (Acesso Liberado)</option>
                <option value="blocked">Bloqueado / Suspenso</option>
              </select>
            </div>
          </div>
        </div>

        {/* Bloco 2: Dados da Empresa e Endereço Completo */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h2 className="text-base font-bold text-gray-900">2. Dados do Estabelecimento e Endereço Completo</h2>
            {storeForm.id ? (
              <span className="text-[11px] bg-emerald-50 text-emerald-800 px-2.5 py-1 rounded-lg font-semibold">
                Loja vinculada ativa
              </span>
            ) : (
              <span className="text-[11px] bg-amber-50 text-amber-800 px-2.5 py-1 rounded-lg font-semibold">
                Preencha o nome abaixo para criar e vincular a loja ao cliente
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="font-bold text-gray-700 block mb-1">Razão Social / Nome Fantasia</label>
              <input
                type="text"
                value={storeForm.name}
                onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })}
                placeholder="Ex: Agropecuária Central"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">CNPJ</label>
              <input
                type="text"
                inputMode="numeric"
                value={storeForm.cnpj}
                onChange={(e) => setStoreForm({ ...storeForm, cnpj: formatCNPJ(e.target.value) })}
                placeholder="00.000.000/0001-00"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">WhatsApp Bot IA</label>
              <input
                type="text"
                inputMode="tel"
                value={storeForm.phone_whatsapp}
                onChange={(e) => setStoreForm({ ...storeForm, phone_whatsapp: formatPhone(e.target.value) })}
                placeholder="(51) 99999-9999"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
            <div>
              <label className="font-bold text-gray-700 block mb-1">
                CEP {cepLoading && <span className="text-emerald-700 font-normal">(buscando...)</span>}
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={storeForm.zip_code}
                onChange={(e) => handleCepChange(e.target.value)}
                placeholder="00000-000"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
              {cepMessage && (
                <span className={`text-[10px] mt-1 block ${cepMessage.includes('não') ? 'text-red-600' : 'text-emerald-700'}`}>
                  {cepMessage}
                </span>
              )}
            </div>
            <div className="md:col-span-3">
              <label className="font-bold text-gray-700 block mb-1">Rua / Logradouro</label>
              <input
                type="text"
                value={storeForm.street}
                onChange={(e) => setStoreForm({ ...storeForm, street: e.target.value })}
                placeholder="Ex: Rua Júlio de Castilhos"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Número</label>
              <input
                ref={numberInputRef}
                type="text"
                value={storeForm.street_number}
                onChange={(e) => setStoreForm({ ...storeForm, street_number: e.target.value })}
                placeholder="123"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Bairro</label>
              <input
                type="text"
                value={storeForm.neighborhood}
                onChange={(e) => setStoreForm({ ...storeForm, neighborhood: e.target.value })}
                placeholder="Centro"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="font-bold text-gray-700 block mb-1">Cidade</label>
              <input
                type="text"
                value={storeForm.city}
                onChange={(e) => setStoreForm({ ...storeForm, city: e.target.value })}
                placeholder="Cachoeira do Sul"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">UF (Estado)</label>
              <input
                type="text"
                maxLength={2}
                value={storeForm.state_uf}
                onChange={(e) => setStoreForm({ ...storeForm, state_uf: e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase() })}
                placeholder="RS"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Dia de Vencimento</label>
              <input
                type="number"
                min="1"
                max="28"
                value={storeForm.due_day}
                onChange={(e) => setStoreForm({ ...storeForm, due_day: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Observações Técnicas e Anotações do Cliente</label>
            <textarea
              rows={3}
              value={profileForm.notes}
              onChange={(e) => setProfileForm({ ...profileForm, notes: e.target.value })}
              placeholder="Anotações internas sobre contrato, suporte, integrações ou histórico do cliente..."
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 px-6 rounded-xl cursor-pointer shadow-sm"
            >
              {saving ? 'A guardar...' : 'Salvar Todos os Dados do Cliente'}
            </button>
          </div>
        </div>
      </form>

      {/* Bloco 3: Redefinição de Senha e Identificadores RLS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h3 className="text-base font-bold text-gray-900 mb-2">Redefinição de Senha</h3>
          <p className="text-xs text-gray-500 mb-4">
            Defina uma nova senha manualmente ou envie o e-mail oficial de recuperação.
          </p>
          <form onSubmit={handleResetPassword} className="space-y-3 text-xs">
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nova senha (mín. 6 caracteres)"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={saving}
                className="bg-blue-900 hover:bg-blue-950 text-white font-semibold py-2 px-4 rounded-xl cursor-pointer"
              >
                Definir Nova Senha
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSendResetEmail}
                className="bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold py-2 px-4 rounded-xl cursor-pointer"
              >
                Enviar Link por E-mail
              </button>
            </div>
          </form>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-gray-900 mb-2">Identificadores do Sistema (RLS)</h3>
            <div className="space-y-1.5 text-[11px] font-mono text-gray-600 bg-gray-50 p-3 rounded-xl">
              <div>USER_ID: {data?.user?.id}</div>
              <div>STORE_ID: {data?.store?.id || 'N/A'}</div>
              <div>CRIADO EM: {data?.user?.created_at ? new Date(data.user.created_at).toLocaleString() : '-'}</div>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-gray-100 flex justify-between items-center">
            <span className="text-xs text-red-700 font-semibold">Zona Crítica</span>
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold py-2 px-4 rounded-xl text-xs cursor-pointer"
            >
              Excluir Usuário Permanentemente
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
