'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [authorized, setAuthorized] = useState<boolean | null>(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    const verifyStored = async () => {
      const saved = sessionStorage.getItem('prosperis_admin_pass')
      if (!saved) {
        setAuthorized(false)
        return
      }
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: saved }),
      })
      if (res.ok) {
        setAuthorized(true)
      } else {
        sessionStorage.removeItem('prosperis_admin_pass')
        setAuthorized(false)
      }
    }
    verifyStored()
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setChecking(true)
    setError('')

    const res = await fetch('/api/admin/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })

    if (res.ok) {
      sessionStorage.setItem('prosperis_admin_pass', password)
      setAuthorized(true)
    } else {
      const json = await res.json()
      setError(json.error || 'Senha incorreta.')
    }
    setChecking(false)
  }

  const handleExitAdmin = () => {
    sessionStorage.removeItem('prosperis_admin_pass')
    window.location.href = '/'
  }

  if (authorized === null) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] flex items-center justify-center text-emerald-900 font-semibold text-sm">
        A verificar acesso...
      </main>
    )
  }

  if (!authorized) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] flex flex-col justify-center items-center p-6 text-[#1A1A1A]">
        <div className="max-w-sm w-full bg-white rounded-2xl shadow-xl p-8 border border-gray-100">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-blue-950 text-white font-bold text-xl mb-3">
              P
            </div>
            <h1 className="text-xl font-extrabold text-gray-900">Central Admin</h1>
            <p className="text-xs text-gray-500 mt-1">Digite a senha mestra para gerenciar o sistema</p>
          </div>

          {error && (
            <div className="mb-4 p-3 text-xs bg-red-50 text-red-700 rounded-xl border border-red-200 text-center font-semibold">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                Senha de Administrador
              </label>
              <input
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite a senha"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none focus:border-blue-900"
              />
            </div>

            <button
              type="submit"
              disabled={checking}
              className="w-full bg-blue-950 hover:bg-blue-900 text-white font-semibold py-3 px-4 rounded-xl text-sm cursor-pointer transition-all"
            >
              {checking ? 'Verificando...' : 'Acessar Central Admin'}
            </button>
          </form>

          <div className="mt-6 pt-10 border-t border-gray-100 text-center">
            <a href="/" className="text-xs font-semibold text-gray-500 hover:text-gray-800">
              Voltar para a tela inicial
            </a>
          </div>
        </div>
      </main>
    )
  }

  const navItems = [
    { href: '/admin', label: 'Visão Geral', active: pathname === '/admin' },
    { href: '/admin/users', label: 'Usuários & Lojistas', active: pathname.startsWith('/admin/users') },
    { href: '/admin/planos', label: 'Planos & Pagamentos', active: pathname.startsWith('/admin/planos') },
  ]

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1A1A1A]">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-950 text-white font-bold flex items-center justify-center text-sm">
              P
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-gray-950 text-base">Prosperis</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-950 text-white px-2 py-0.5 rounded-md">
                  Central Admin
                </span>
              </div>
              <p className="text-[11px] text-gray-500">Gestão de usuários, planos, financeiro e monitoramento</p>
            </div>
          </div>

          <nav className="flex items-center gap-2 flex-wrap">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                  item.active
                    ? 'bg-emerald-800 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {item.label}
              </a>
            ))}
            <button
              onClick={handleExitAdmin}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-gray-300 text-gray-700 hover:bg-gray-50 ml-2 cursor-pointer"
            >
              Sair do Admin
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 md:p-8">{children}</main>
    </div>
  )
}
