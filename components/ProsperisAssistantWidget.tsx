'use client'

import React, { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const QUICK_PROMPTS = [
  'O que está crítico ou acabando no estoque?',
  'Quais produtos têm validade próxima?',
  'Resumo das vendas e giro do estoque',
  'Quais itens estão parados sem giro?',
]

function renderInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-bold text-gray-900">
          {part.slice(2, -2)}
        </strong>
      )
    }
    return <React.Fragment key={i}>{part}</React.Fragment>
  })
}

function FormattedAssistantMessage({ content }: { content: string }) {
  const lines = content.split('\n')

  return (
    <div className="space-y-1.5 text-[12.5px] leading-relaxed text-gray-700">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim()
        if (!line) return <div key={idx} className="h-1" />

        // Cabeçalhos Markdown (### ou ##)
        if (line.startsWith('### ') || line.startsWith('## ')) {
          const title = line.replace(/^#{2,3}\s+/, '').replace(/\*\*/g, '')
          return (
            <div
              key={idx}
              className="text-[11px] font-extrabold uppercase tracking-wider text-blue-950 bg-blue-50/80 border-l-3 border-blue-900 px-2.5 py-1 rounded-r-md mt-2"
            >
              {title}
            </div>
          )
        }

        // Itens de lista (* ou - ou •)
        if (/^(\*|-|•)\s+/.test(line)) {
          const cleanItem = line.replace(/^(\*|-|•)\s+/, '')
          const isCritical = /cr[ií]tico|comprar hoje|zerado|vence em/i.test(cleanItem)
          const isAttention = /aten[cç][aã]o|programar/i.test(cleanItem)

          return (
            <div
              key={idx}
              className={`flex items-start gap-2 rounded-xl px-2.5 py-1.5 border ${
                isCritical
                  ? 'bg-red-50/70 border-red-200/80'
                  : isAttention
                  ? 'bg-amber-50/70 border-amber-200/80'
                  : 'bg-gray-50/90 border-gray-200/70'
              }`}
            >
              <span
                className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                  isCritical ? 'bg-red-600' : isAttention ? 'bg-amber-500' : 'bg-emerald-600'
                }`}
              />
              <div className="flex-1 text-[12px] leading-snug">
                {renderInlineBold(cleanItem)}
              </div>
            </div>
          )
        }

        // Parágrafo normal
        return (
          <p key={idx} className="text-[12.5px] text-gray-700">
            {renderInlineBold(line)}
          </p>
        )
      })}
    </div>
  )
}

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

  if (pathname?.startsWith('/admin')) {
    return null
  }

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
        <div className="fixed bottom-20 right-5 z-50 w-[380px] sm:w-[430px] max-w-[calc(100vw-2rem)] h-[560px] max-h-[calc(100vh-6.5rem)] bg-white rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden">
          <div className="bg-blue-950 text-white px-4 py-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs font-extrabold flex items-center gap-2">
                <span>Assistente Prosperis</span>
                <span className="text-[10px] bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 px-2 py-0.5 rounded-full">
                  IA Conectada ao Estoque
                </span>
              </div>
              <p className="text-[11px] text-blue-200 mt-0.5">
                Análise preditiva de ruptura, validades e giro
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
                <div className="bg-white border border-gray-200 rounded-2xl p-3.5 text-xs text-gray-700 shadow-2xs leading-relaxed">
                  Olá! Sou o <strong className="text-gray-900">Assistente Prosperis</strong>. Já analisei seu estoque, velocidade de vendas (CMD) e datas de validade. O que deseja consultar?
                </div>
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-1">
                    Perguntas rápidas
                  </p>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="block w-full text-left text-[11.5px] font-medium bg-white hover:bg-emerald-50 text-gray-800 border border-gray-200 hover:border-emerald-400 rounded-xl px-3 py-2 transition-all cursor-pointer"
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
                  {isUser ? (
                    <div className="max-w-[82%] rounded-2xl rounded-br-sm px-3.5 py-2.5 text-xs bg-emerald-700 text-white shadow-2xs leading-relaxed">
                      {m.content}
                    </div>
                  ) : (
                    <div className="max-w-[92%] rounded-2xl rounded-bl-sm px-3.5 py-3 bg-white border border-gray-200/90 shadow-2xs">
                      <FormattedAssistantMessage content={m.content} />
                      {m.channel === 'whatsapp' && (
                        <div className="text-[9px] text-gray-400 mt-1.5 pt-1 border-t border-gray-100">
                          Enviado via WhatsApp
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-200 rounded-2xl px-3.5 py-2.5 text-xs text-gray-500 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                  Calculando cobertura e giro do estoque...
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
              placeholder="Ex: O que precisa comprar hoje?"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs outline-none focus:border-emerald-700"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl text-xs cursor-pointer"
            >
              Enviar
            </button>
          </form>
        </div>
      )}
    </>
  )
}
