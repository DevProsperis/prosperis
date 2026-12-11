'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const QUICK_PROMPTS = [
  'O que está zerado ou acabando no estoque?',
  'Quais produtos vencem nos próximos 15 dias?',
  'Qual foi meu faturamento nos últimos 30 dias?',
  'Como importo minha planilha de vendas?',
]

export default function ProsperisAssistantWidget() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<any[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [initialLoaded, setInitialLoaded] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [hasClientSession, setHasClientSession] = useState(false)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const syncAuth = async () => {
      const { data } = await supabase.auth.getSession()
      const accessToken = data?.session?.access_token || null
      setToken(accessToken)

      // Verifica também se há sessão/loja salva no storage do navegador
      const hasLocalAuth =
        Boolean(accessToken) ||
        Object.keys(localStorage).some(
          (k) => k.includes('supabase') || k.includes('prosperis') || k.includes('store')
        )
      setHasClientSession(hasLocalAuth)
    }

    syncAuth()

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const accessToken = session?.access_token || null
      setToken(accessToken)
      setHasClientSession(Boolean(accessToken))
      setInitialLoaded(false)
    })

    return () => {
      listener?.subscription?.unsubscribe()
    }
  }, [pathname])

  useEffect(() => {
    if (!open || !token || initialLoaded) return
    fetch('/api/assistant/chat', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.messages) setMessages(data.messages)
        setInitialLoaded(true)
      })
      .catch(() => setInitialLoaded(true))
  }, [open, token, initialLoaded])

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, open, loading])

  // Oculta apenas na Central Admin
  if (pathname?.startsWith('/admin')) {
    return null
  }

  // Se estiver na raiz '/' sem nenhuma sessão ativa (tela de login), não exibe
  if (pathname === '/' && !hasClientSession) {
    return null
  }

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim()
    if (!content || loading) return

    if (!token) {
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', content },
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: 'Faça login na sua conta de lojista para consultar os dados da sua loja.',
        },
      ])
      if (!textToSend) setInput('')
      return
    }

    const optimisticUser = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content,
      channel: 'web',
      created_at: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, optimisticUser])
    if (!textToSend) setInput('')
    setLoading(true)

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: content }),
      })
      const data = await res.json()
      if (res.ok && data?.message) {
        setMessages((prev) => [...prev, data.message])
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: data?.error || 'Não foi possível obter resposta agora. Tente novamente.',
          },
        ])
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: 'Erro de conexão ao consultar o Assistente Prosperis.',
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-5 right-5 z-50 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-3 rounded-full shadow-lg flex items-center gap-2.5 text-xs font-extrabold transition-all cursor-pointer"
      >
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-pulse" />
        {open ? 'Fechar Assistente' : 'Assistente IA'}
      </button>

      {open && (
        <div className="fixed bottom-20 right-5 z-50 w-[360px] sm:w-[400px] max-w-[calc(100vw-2.5rem)] h-[520px] max-h-[calc(100vh-7rem)] bg-white rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden">
          <div className="bg-blue-950 text-white px-4 py-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs font-extrabold flex items-center gap-2">
                <span>Assistente Prosperis</span>
                <span className="text-[10px] bg-emerald-600/30 border border-emerald-400/40 text-emerald-200 px-2 py-0.5 rounded-full">
                  IA Conectada ao Estoque
                </span>
              </div>
              <p className="text-[11px] text-blue-200 mt-0.5">
                Consulte estoque, validades, vendas e ajuda do sistema
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-blue-200 hover:text-white text-sm font-bold px-2 py-1 cursor-pointer"
            >
              ✕
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F9FA]">
            {messages.length === 0 && (
              <div className="space-y-3">
                <div className="bg-white border border-gray-200 rounded-2xl p-3.5 text-xs text-gray-700 shadow-2xs">
                  Olá! Sou o <strong>Assistente Prosperis</strong>. Tenho acesso em tempo real ao estoque, validades e histórico de vendas da sua loja. Como posso ajudar hoje?
                </div>
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-1">
                    Sugestões rápidas
                  </p>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="block w-full text-left text-[11px] font-medium bg-white hover:bg-emerald-50 text-gray-800 border border-gray-200 hover:border-emerald-400 rounded-xl px-3 py-2 transition-all cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => {
              const isUser = m.role === 'user'
              return (
                <div key={m.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-wrap leading-relaxed ${
                      isUser
                        ? 'bg-emerald-700 text-white rounded-br-sm'
                        : 'bg-white border border-gray-200 text-gray-800 rounded-bl-sm shadow-2xs'
                    }`}
                  >
                    {m.content}
                    {m.channel === 'whatsapp' && (
                      <div className="text-[9px] opacity-70 mt-1">via WhatsApp</div>
                    )}
                  </div>
                </div>
              )
            })}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-200 rounded-2xl px-3.5 py-2.5 text-xs text-gray-500">
                  Analisando dados da loja...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage()
            }}
            className="p-3 bg-white border-t border-gray-200 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre estoque, validade, vendas..."
              className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-xs outline-none focus:border-emerald-700"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold px-3.5 py-2 rounded-xl text-xs cursor-pointer"
            >
              Enviar
            </button>
          </form>
        </div>
      )}
    </>
  )
}
