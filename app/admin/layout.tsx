'use client'

import { ProsperisLogo } from '../../components/ProsperisLogo'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [authorized, setAuthorized] = useState(false)
  const [checking, setChecking] = useState(true)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const verifyPass = async (passToTest: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passToTest }),
      })
      if (res.ok) return { ok: true }
      const json = await res.json().catch(() => ({}))
      return { ok: false, error: json.error || 'Senha mestra incorreta.' }
    } catch {
      return { ok: false, error: 'Erro de conexão com o servidor.' }
    }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem('prosperis_admin_pass') || ''
    if (!saved) {
      setChecking(false)
      return
    }
    verifyPass(saved).then((res) => {
      if (res.ok) setAuthorized(true)
      else sessionStorage.removeItem('prosperis_admin_pass')
      setChecking(false)
    })
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    const res = await verifyPass(password)
    if (res.ok) {
      sessionStorage.setItem('prosperis_admin_pass', password)
      setAuthorized(true)
    } else {
      setError(res.error || 'Senha mestra incorreta.')
    }
    setSubmitting(false)
  }

  const handleLogout = () => {
    sessionStorage.removeItem('prosperis_admin_pass')
    setAuthorized(false)
    setPassword('')
  }

  if (checking) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center text-xs font-semibold text-gray-500">
        Verificando credenciais da Central Admin...
      </div>
    )
  }

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-gray-200 shadow-lg p-8 max-w-sm w-full space-y-5">
          <div className="text-center">
            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-blue-950 text-white px-3 py-1 rounded-md">
              Acesso Restrito
            </span>
            <h1 className="text-xl font-extrabold text-gray-900 mt-3">Central Admin Prosperis</h1>
            <p className="text-xs text-gray-500 mt-1">Informe a senha mestra para gerenciar a plataforma.</p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold text-center">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Senha mestra"
              className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm outline-none focus:border-blue-950"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-blue-950 hover:bg-blue-900 text-white font-semibold py-3 rounded-xl text-sm cursor-pointer"
            >
              {submitting ? 'Autenticando...' : 'Entrar na Central Admin'}
            </button>
          </form>

          <div className="text-center pt-2">
            <a href="/" className="text-xs text-gray-500 hover:underline">
              Voltar para o site
            </a>
          </div>
        </div>
      </div>
    )
  }

  const navItems = [
    { href: '/admin', label: 'Visão Geral', active: pathname === '/admin' },
    { href: '/admin/users', label: 'Usuários & Lojistas', active: pathname?.startsWith('/admin/users') },
    { href: '/admin/planos', label: 'Planos & Pagamentos', active: pathname?.startsWith('/admin/planos') },
    { href: '/admin/caixa', label: 'Caixa', active: pathname?.startsWith('/admin/caixa') },
  ]

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1A1A1A]">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ProsperisLogo size="sm" />
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-blue-950 text-white px-2 py-0.5 rounded-md">
                  Central Admin
                </span>
              </div>
              <p className="text-[11px] text-gray-500">Gestão de usuários, planos, caixa e monitoramento</p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-2">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                  item.active
                    ? 'bg-emerald-800 text-white shadow-xs'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {item.label}
              </a>
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 cursor-pointer ml-1"
            >
              Sair do Admin
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">{children}</main>
    </div>
  )
}
