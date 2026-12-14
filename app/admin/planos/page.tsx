'use client'

import { useEffect, useState } from 'react'

export default function AdminPlanosPagamentosPage() {
  const [plans, setPlans] = useState<any[]>([])
  const [subscriptions, setSubscriptions] = useState<any[]>([])
  const [payments, setPayments] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [mpToken, setMpToken] = useState('')
  const [mpConnected, setMpConnected] = useState(false)

  const [pixForm, setPixForm] = useState({
    pix_key_type: 'E-mail',
    pix_key: '',
    pix_receiver_name: '',
    pix_receiver_city: '',
    pix_bank_name: '',
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [planForm, setPlanForm] = useState({
    name: '',
    price_monthly: '',
    max_products: '150',
    max_simulations: '4',
    max_ai_queries: '30',
    description: '',
  })

  const getPass = () => sessionStorage.getItem('prosperis_admin_pass') || ''

  const loadData = async () => {
    setLoading(true)
    const res = await fetch(`/api/admin/plans?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'x-admin-password': getPass() },
    })
    const json = await res.json()
    if (res.ok) {
      setPlans(json.plans || [])
      setSubscriptions(json.subscriptions || [])
      setPayments(json.payments || [])
      if (json.pix) {
        setMpToken('')
        setMpConnected(Boolean(json.pix.mp_connected || json.pix.mp_access_token))
        setPixForm({
          pix_key_type: json.pix.pix_key_type || 'E-mail',
          pix_key: json.pix.pix_key || '',
          pix_receiver_name: json.pix.pix_receiver_name || '',
          pix_receiver_city: json.pix.pix_receiver_city || '',
          pix_bank_name: json.pix.pix_bank_name || '',
        })
      }
    }
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleSaveMercadoPago = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!mpToken.trim() && mpConnected) {
      if (!confirm('O campo do Access Token está vazio. Deseja realmente REMOVER a integração do Mercado Pago?')) {
        return
      }
    }
    setSaving(true)
    const res = await fetch('/api/admin/plans', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({ action: 'save_mercadopago', mp_access_token: mpToken }),
    })
    if (res.ok) {
      alert(
        mpToken.trim()
          ? 'Conta Mercado Pago sincronizada! Todos os QR Codes Pix serão gerados oficialmente pelo Mercado Pago com baixa automática.'
          : 'Token removido. O sistema voltará a usar a chave Pix estática.'
      )
      await loadData()
    }
    setSaving(false)
  }

  const handleSavePix = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const res = await fetch('/api/admin/plans', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({ action: 'save_pix', ...pixForm }),
    })
    if (res.ok) {
      alert('Dados de reserva Pix atualizados!')
      await loadData()
    }
    setSaving(false)
  }

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    const res = await fetch('/api/admin/plans', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({
        action: editingId ? 'update_plan' : 'create_plan',
        id: editingId,
        ...planForm,
      }),
    })

    if (res.ok) {
      setEditingId(null)
      setPlanForm({ name: '', price_monthly: '', max_products: '150', max_simulations: '4', max_ai_queries: '30', description: '' })
      await loadData()
    }
    setSaving(false)
  }

  const handleEditClick = (p: any) => {
    setEditingId(p.id)
    setPlanForm({
      name: p.name,
      price_monthly: String(p.price_monthly),
      max_products: String(p.max_products),
      max_simulations: String(p.max_simulations),
      max_ai_queries: String(p.max_ai_queries || 30),
      description: p.description || '',
    })
  }

  const handleDeletePlan = async (id: string) => {
    if (!confirm('Deseja desativar este plano do catálogo?')) return
    await fetch('/api/admin/plans', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': getPass(),
      },
      body: JSON.stringify({ action: 'delete_plan', id }),
    })
    await loadData()
  }

  if (loading) return <div className="p-8 text-center text-xs text-gray-500">A carregar planos e pagamentos...</div>

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold text-gray-900">Planos & Pagamentos</h1>
        <p className="text-xs text-gray-500 mt-1">
          Gerencie os planos comerciais (Basic, Pro, Avançado), limites mensais e integração Pix Mercado Pago.
        </p>
      </div>

      {/* Integração Oficial Mercado Pago */}
      <div className="bg-white rounded-2xl border border-blue-200 shadow-sm p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-blue-950">Integração Mercado Pago (QR Code Pix Oficial)</h2>
              <span
                className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                  mpConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {mpConnected ? 'Sincronizado' : 'Não Configurado'}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Cole o seu <span className="font-semibold text-gray-700">Access Token de Produção</span> (começa com{' '}
              <code className="bg-gray-100 px-1.5 py-0.5 rounded">APP_USR-...</code>).
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveMercadoPago} className="flex flex-col md:flex-row gap-3 text-xs items-end">
          <div className="flex-1 w-full">
            <label className="font-bold text-gray-700 block mb-1">Access Token de Produção (Mercado Pago)</label>
            <input
              type="password"
              value={mpToken}
              onChange={(e) => setMpToken(e.target.value)}
              placeholder="APP_USR-0000000000000000-000000-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx-000000000"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300 font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="bg-blue-950 hover:bg-blue-900 text-white font-semibold py-2.5 px-6 rounded-xl cursor-pointer shadow-sm shrink-0"
          >
            {saving ? 'A salvar...' : 'Sincronizar Mercado Pago'}
          </button>
        </form>
      </div>

      {/* Configuração de Reserva (Pix Estático) */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
        <div className="mb-4">
          <h2 className="text-sm font-extrabold text-gray-800">Chave Pix de Contingência</h2>
        </div>

        <form onSubmit={handleSavePix} className="grid grid-cols-1 md:grid-cols-6 gap-3 text-xs items-end">
          <div>
            <label className="font-bold text-gray-700 block mb-1">Tipo de Chave</label>
            <select
              value={pixForm.pix_key_type}
              onChange={(e) => setPixForm({ ...pixForm, pix_key_type: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white"
            >
              <option value="E-mail">E-mail</option>
              <option value="CPF">CPF</option>
              <option value="CNPJ">CNPJ</option>
              <option value="Telefone">Telefone</option>
              <option value="Chave Aleatória">Chave Aleatória</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="font-bold text-gray-700 block mb-1">Chave Pix</label>
            <input
              type="text"
              value={pixForm.pix_key}
              onChange={(e) => setPixForm({ ...pixForm, pix_key: e.target.value })}
              placeholder="Ex: dev.prosperis@gmail.com"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
            />
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Nome do Recebedor</label>
            <input
              type="text"
              maxLength={25}
              value={pixForm.pix_receiver_name}
              onChange={(e) => setPixForm({ ...pixForm, pix_receiver_name: e.target.value })}
              placeholder="PROSPERIS"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
            />
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Banco</label>
            <input
              type="text"
              value={pixForm.pix_bank_name}
              onChange={(e) => setPixForm({ ...pixForm, pix_bank_name: e.target.value })}
              placeholder="Mercado Pago"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
            />
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Cidade</label>
            <input
              type="text"
              maxLength={15}
              value={pixForm.pix_receiver_city}
              onChange={(e) => setPixForm({ ...pixForm, pix_receiver_city: e.target.value })}
              placeholder="CACHOEIRA DO SUL"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
            />
          </div>

          <div className="md:col-span-6 flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2 px-5 rounded-xl cursor-pointer"
            >
              Salvar Dados de Contingência
            </button>
          </div>
        </form>
      </div>

      {/* Cadastro e Edição de Planos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-base font-bold text-gray-900 mb-4">
            {editingId ? 'Editar Plano' : 'Cadastrar Novo Plano'}
          </h2>
          <form onSubmit={handleSavePlan} className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Nome do Plano</label>
              <input
                required
                type="text"
                value={planForm.name}
                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                placeholder="Ex: Pro"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Valor Mensal (R$)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={planForm.price_monthly}
                  onChange={(e) => setPlanForm({ ...planForm, price_monthly: e.target.value })}
                  placeholder="59.90"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">Produtos / Simulação</label>
                <input
                  required
                  type="number"
                  value={planForm.max_products}
                  onChange={(e) => setPlanForm({ ...planForm, max_products: e.target.value })}
                  placeholder="500 (ou 999999)"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Simulações / Mês</label>
                <input
                  required
                  type="number"
                  value={planForm.max_simulations}
                  onChange={(e) => setPlanForm({ ...planForm, max_simulations: e.target.value })}
                  placeholder="20 (ou 999999)"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">Consultas IA / Mês</label>
                <input
                  required
                  type="number"
                  value={planForm.max_ai_queries}
                  onChange={(e) => setPlanForm({ ...planForm, max_ai_queries: e.target.value })}
                  placeholder="90 (ou 999999)"
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-gray-700 block mb-1">Descrição Comercial</label>
              <textarea
                rows={2}
                value={planForm.description}
                onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-300"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2.5 px-4 rounded-xl cursor-pointer"
              >
                {saving ? 'A guardar...' : editingId ? 'Atualizar Plano' : 'Criar Plano'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null)
                    setPlanForm({ name: '', price_monthly: '', max_products: '150', max_simulations: '4', max_ai_queries: '30', description: '' })
                  }}
                  className="bg-gray-100 text-gray-700 font-semibold py-2.5 px-4 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((p) => {
            const isUnlimProd = Number(p.max_products) >= 999999
            const isUnlimSim = Number(p.max_simulations) >= 999999
            const isUnlimAi = Number(p.max_ai_queries) >= 999999
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-col justify-between">
                <div>
                  <div className="flex justify-between items-start gap-2">
                    <h3 className="text-base font-extrabold text-emerald-950">{p.name}</h3>
                    <span className="text-base font-extrabold text-emerald-700 shrink-0">
                      R$ {Number(p.price_monthly).toFixed(2)}<span className="text-[10px] font-normal text-gray-400">/mês</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 mt-2">{p.description || 'Sem descrição.'}</p>
                  <ul className="mt-4 space-y-1.5 text-xs text-gray-700 font-medium">
                    <li>• {isUnlimSim ? 'Simulações ilimitadas' : `${p.max_simulations} simulações/mês`}</li>
                    <li>• {isUnlimProd ? 'Produtos ilimitados/simulação' : `Até ${p.max_products} produtos/simulação`}</li>
                    <li>• {isUnlimAi ? 'Consultas IA ilimitadas' : `${p.max_ai_queries || 30} consultas IA/mês`}</li>
                  </ul>
                </div>

                <div className="flex gap-2 mt-5 pt-3 border-t border-gray-100">
                  <button
                    onClick={() => handleEditClick(p)}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-900 font-semibold text-xs cursor-pointer"
                  >
                    Editar
                  </button>
                  <button
                    onClick={() => handleDeletePlan(p.id)}
                    className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 font-semibold text-xs cursor-pointer"
                  >
                    Desativar
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Assinaturas por Loja */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-bold text-gray-900 mb-4">Assinaturas Ativas e Controle de Inadimplência</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-gray-600">
            <thead className="bg-gray-100 text-gray-700 uppercase">
              <tr>
                <th className="p-3">Loja</th>
                <th className="p-3">Plano</th>
                <th className="p-3">Valor</th>
                <th className="p-3">Vencimento</th>
                <th className="p-3">Status</th>
                <th className="p-3">Gestão</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((sub) => (
                <tr key={sub.id} className="border-b border-gray-100">
                  <td className="p-3 font-bold text-gray-900">{sub.store?.name || 'Loja'}</td>
                  <td className="p-3 font-semibold text-blue-900">{sub.plan_name}</td>
                  <td className="p-3 font-bold">R$ {Number(sub.amount).toFixed(2)}</td>
                  <td className="p-3">{new Date(sub.current_period_end).toLocaleDateString('pt-BR')}</td>
                  <td className="p-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold ${
                        sub.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {sub.status === 'active' ? 'Ativa' : sub.status}
                    </span>
                  </td>
                  <td className="p-3">
                    {sub.store?.user_id && (
                      <a
                        href={`/admin/users/${sub.store.user_id}/financeiro`}
                        className="text-emerald-700 font-bold hover:underline"
                      >
                        Abrir Financeiro
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Histórico Global de Pagamentos */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-bold text-gray-900 mb-4">Histórico Global de Pagamentos</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-gray-600">
            <thead className="bg-gray-100 text-gray-700 uppercase">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3">Estabelecimento</th>
                <th className="p-3">Plano</th>
                <th className="p-3">Método</th>
                <th className="p-3">Valor</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((tx) => (
                <tr key={tx.id} className="border-b border-gray-100">
                  <td className="p-3">{new Date(tx.paid_at || tx.created_at).toLocaleDateString('pt-BR')}</td>
                  <td className="p-3 font-bold text-gray-900">{tx.store?.name || '-'}</td>
                  <td className="p-3">{tx.plan_name}</td>
                  <td className="p-3">{tx.payment_method}</td>
                  <td className="p-3 font-bold text-emerald-800">R$ {Number(tx.amount).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
