'use client'

import { useEffect, useState } from 'react'
import { useParams, usePathname } from 'next/navigation'

export default function UserDetailLayout({ children }: { children: React.ReactNode }) {
  const params = useParams()
  const pathname = usePathname()
  const userId = params.id as string
  const [info, setInfo] = useState<any>(null)

  useEffect(() => {
    const load = async () => {
      const adminPass = sessionStorage.getItem('prosperis_admin_pass') || ''
      const res = await fetch(`/api/admin/users/${userId}`, {
        headers: { 'x-admin-password': adminPass },
      })
      if (res.ok) setInfo(await res.json())
    }
    load()
  }, [userId])

  const tabs = [
    { href: `/admin/users/${userId}/financeiro`, label: 'Financeiro & Assinatura' },
    { href: `/admin/users/${userId}/tecnica`, label: 'Técnica & Cadastro' },
    { href: `/admin/users/${userId}/monitoramento`, label: 'Monitoramento & Uso' },
  ]

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <a href="/admin/users" className="text-xs font-semibold text-emerald-700 hover:underline">
              &larr; Voltar para Lista de Usuários
            </a>
            <h1 className="text-xl font-extrabold text-gray-900 mt-1">
              {info?.user?.full_name || 'Carregando usuário...'}
            </h1>
            <p className="text-xs text-gray-500">
              {info?.user?.email} {info?.store ? `• Loja: ${info.store.name} (${info.store.cnpj})` : ''}
            </p>
          </div>

          {info && (
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-900">
                Plano: {info.subscription?.plan_name || 'Starter'}
              </span>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  info.user.status === 'blocked'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {info.user.status === 'blocked' ? 'Bloqueado' : 'Ativo'}
              </span>
            </div>
          )}
        </div>

        <div className="flex gap-2 border-t border-gray-100 pt-4 flex-wrap">
          {tabs.map((t) => {
            const active = pathname === t.href
            return (
              <a
                key={t.href}
                href={t.href}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  active
                    ? 'bg-emerald-800 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {t.label}
              </a>
            )
          })}
        </div>
      </div>

      <div>{children}</div>
    </div>
  )
}
