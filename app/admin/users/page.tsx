'use client'

import { useEffect, useState } from 'react'
import { formatCNPJ, formatPhone } from '../../../lib/masks'

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([])
  const [plans, setPlans] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    store_name: '',
    cnpj: '',
    city: '',
    phone_whatsapp: '',
    plan_id: '',
  })
  const [saving, setSaving] = useState(false)

  const [resetTarget, setResetTarget] = useState<any>(null)
  const [newPassword, setNewPassword] = useState('')

  const getPass = () => sessionStorage.getItem('prosperis_admin_pass') || ''

  const fetchAll = async () => {
    setLoading(true)
    const headers = { 'x-admin-password': getPass() }
    const [uRes, pRes] = await Promise.all([
      fetch(`/api/admin/users?t=${Date.now()}`, { cache: 'no-store', headers }),
      fetch(`/api/admin/plans?t=${Date.now()}`, { cache: 'no-store', headers }),
    ])

    const uJson = await uRes.json()
    const pJson = await pRes.json()
    if (uJson.users) setUsers(uJson.users)
    if (pJson.plans) setPlans(pJson.plans)
    setLoading(false)
  }

  useEffect(() => {
    fetchAll()
  }, [])

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    const res = await fetch('/api/admin/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify(form),
    })

    const json = await res.json()
    if (!res.ok) {
      alert(`Erro: ${json.error}`)
    } else {
      setShowCreate(false)
      setForm({ full_name: '', email: '', password: '', store_name: '', cnpj: '', city: '', phone_whatsapp: '', plan_id: '' })
      await fetchAll()
    }
    setSaving(false)
  }

  const handleQuickPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetTarget) return

    const res = await fetch(`/api/admin/users/${resetTarget.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({ action: 'reset_password', new_password: newPassword }),
    })

    const json = await res.json()
    if (!res.ok) alert(`Erro: ${json.error}`)
    else {
      alert('Senha redefinida com sucesso!')
      setResetTarget(null)
      setNewPassword('')
    }
  }

  const handleDeleteUser = async (user: any) => {
    if (!confirm(`Tem certeza que deseja excluir permanentemente o usuário ${user.email} e sua loja?`)) return

    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: 'DELETE',
      headers: { 'x-admin-password': getPass() },
    })
    const json = await res.json()
    if (!res.ok) alert(`Erro: ${json.error}`)
    else await fetchAll()
  }

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase()
    return (
      u.email?.toLowerCase().includes(q) ||
      u.full_name?.toLowerCase().includes(q) ||
      u.store?.name?.toLowerCase().includes(q) ||
      u.store?.cnpj?.toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Gerenciamento de Usuários</h1>
          <p className="text-xs text-gray-500 mt-1">
            Adicione, edite, redefina senhas, exclua ou acesse os painéis individuais de cada usuário.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2.5 px-5 rounded-xl text-xs shadow-sm cursor-pointer"
        >
          + Adicionar Novo Usuário
        </button>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, e-mail, loja ou CNPJ..."
          className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-xs outline-none"
        />
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-500">A carregar usuários...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="bg-gray-100 text-gray-700 uppercase">
                <tr>
                  <th className="p-3.5">Usuário</th>
                  <th className="p-3.5">Loja / CNPJ</th>
                  <th className="p-3.5">Plano</th>
                  <th className="p-3.5">Uso</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Páginas do Usuário</th>
                  <th className="p-3.5">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="p-3.5">
                      <div className="font-bold text-gray-900">{u.full_name}</div>
                      <div className="text-gray-500">{u.email}</div>
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-gray-800">{u.store?.name || 'Sem loja'}</div>
                      <div className="text-[11px] text-gray-400">{u.store?.cnpj || '-'}</div>
                    </td>
                    <td className="p-3.5 font-semibold text-blue-900">{u.subscription?.plan_name || 'Starter'}</td>
                    <td className="p-3.5">
                      <span>{u.usage.products} SKUs</span> • <span>{u.usage.simulations} sim.</span>
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`px-2.5 py-1 rounded-full font-semibold ${
                          u.status === 'blocked'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {u.status === 'blocked' ? 'Bloqueado' : 'Ativo'}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        <a
                          href={`/admin/users/${u.id}/financeiro`}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold"
                        >
                          Financeiro
                        </a>
                        <a
                          href={`/admin/users/${u.id}/tecnica`}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 hover:bg-blue-100 font-semibold"
                        >
                          Técnica
                        </a>
                        <a
                          href={`/admin/users/${u.id}/monitoramento`}
                          className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-800 hover:bg-gray-200 font-semibold"
                        >
                          Monitoramento
                        </a>
                      </div>
                    </td>
                    <td className="p-3.5">
                      <div className="flex gap-2">
                        <button
                          onClick={() => setResetTarget(u)}
                          className="px-2.5 py-1 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100 font-semibold cursor-pointer"
                        >
                          Senha
                        </button>
                        <button
                          onClick={() => handleDeleteUser(u)}
                          className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 font-semibold cursor-pointer"
                        >
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 border border-gray-100">
            <h2 className="text-lg font-extrabold text-emerald-950 mb-4">Cadastrar Novo Usuário e Loja</h2>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Nome Completo</label>
                  <input required type="text" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-gray-300" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">E-mail de Acesso</label>
                  <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-gray-300" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Senha Inicial</label>
                  <input required type="password" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-gray-300" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Plano Inicial</label>
                  <select value={form.plan_id} onChange={(e) => setForm({ ...form, plan_id: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white">
                    <option value="">Plano Starter (Padrão)</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} - R$ {Number(p.price_monthly).toFixed(2)}</option>
                    ))}
                  </select>
                </div>
              </div>

              <hr className="my-2 border-gray-100" />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Nome da Loja</label>
                  <input required type="text" value={form.store_name} onChange={(e) => setForm({ ...form, store_name: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-gray-300" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">CNPJ</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="00.000.000/0001-00"
                    value={form.cnpj}
                    onChange={(e) => setForm({ ...form, cnpj: formatCNPJ(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Cidade / UF</label>
                  <input type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-gray-300" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">WhatsApp</label>
                  <input
                    type="text"
                    inputMode="tel"
                    placeholder="(51) 99999-9999"
                    value={form.phone_whatsapp}
                    onChange={(e) => setForm({ ...form, phone_whatsapp: formatPhone(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 font-semibold cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-emerald-700 text-white font-semibold cursor-pointer">
                  {saving ? 'A salvar...' : 'Criar Usuário'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-gray-100">
            <h2 className="text-base font-extrabold text-gray-900 mb-1">Redefinir Senha</h2>
            <p className="text-xs text-gray-500 mb-4">Usuário: {resetTarget.email}</p>
            <form onSubmit={handleQuickPasswordReset} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Nova Senha (mín. 6 caracteres)</label>
                <input required type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-gray-300" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 font-semibold cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-900 text-white font-semibold cursor-pointer">
                  Confirmar Nova Senha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
