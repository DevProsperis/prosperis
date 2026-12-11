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
  'Resumo executivo das compras da semana',
  'Quais itens estão parados sem giro?',
]

function renderInlineFormatting(text: string) {
  const cleaned = text.replace(/(?<!\*)\*(?!\*)([^*]+)(?<!\*)\*(?!\*)/g, '$1')
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g)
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

function ProductMiniCard({ rawLine }: { rawLine: string }) {
  const cols = rawLine
    .replace(/^-\s*ITEM\s*\|\s*/i, '')
    .split('|')
    .map((c) => c.trim())

  const rank = cols[0] || '#1'
  const status = cols[1] || 'Crítico'
  const title = cols[2] || ''
  const metrics = cols.slice(3).filter((c) => !/^validade:\s*ok$/i.test(c))
  const expiryAlert = metrics.find((m) => /vence|vencido|validade/i.test(m))
  const statChips = metrics.filter((m) => !/vence|vencido|validade/i.test(m))

  const isCritical = /cr[ií]tico|zerado/i.test(status)
  const isAttention = /aten[cç][aã]o/i.test(status)

  const badgeStyle = isCritical
    ? 'bg-red-600 text-white'
    : isAttention
    ? 'bg-amber-500 text-white'
    : 'bg-blue-900 text-white'

  const cardBorder = isCritical
    ? 'border-red-200/90 bg-gradient-to-br from-white to-red-50/40'
    : isAttention
    ? 'border-amber-200/90 bg-gradient-to-br from-white to-amber-50/40'
    : 'border-gray-200 bg-white'

  return (
    <div className={`rounded-xl border p-3 shadow-2xs transition-all ${cardBorder}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md shrink-0 ${badgeStyle}`}
          >
            {rank}
          </span>
          <h4 className="text-[12px] font-bold text-gray-900 leading-snug truncate" title={title}>
            {title}
          </h4>
        </div>
        <span
          className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
            isCritical
              ? 'bg-red-100 text-red-700'
              : isAttention
              ? 'bg-amber-100 text-amber-800'
              : 'bg-gray-100 text-gray-700'
          }`}
        >
          {status}
        </span>
      </div>

      {statChips.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5 mt-2.5">
          {statChips.map((chip, idx) => {
            const [label, ...rest] = chip.split(':')
            const val = rest.join(':').trim()
            const isHighlight = /comprar hoje|\+\d+/i.test(val)
            return (
              <div
                key={idx}
                className="bg-white/90 border border-gray-200/70 rounded-lg px-2 py-1 flex flex-col"
              >
                <span className="text-[9.5px] font-semibold uppercase tracking-wide text-gray-400">
                  {label}
                </span>
                <span
                  className={`text-[11px] font-bold ${
                    isHighlight ? 'text-emerald-700' : 'text-gray-800'
                  }`}
                >
                  {val || label}
                </span>
              </div>
            )
          })}
        </div>
      )}

      {expiryAlert && (
        <div className="mt-2 text-[10.5px] font-semibold text-amber-800 bg-amber-100/70 border border-amber-200 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
          <span>⚠️</span>
          <span>{expiryAlert}</span>
        </div>
      )}
    </div>
  )
}

function FormattedAssistantMessage({ content }: { content: string }) {
  const lines = content.split('\n')

  return (
    <div className="space-y-2 text-[12.5px] leading-relaxed text-gray-700">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim()
        if (!line) return null

        // Card estruturado de produto
        if (/^-\s*ITEM\s*\|/i.test(line)) {
          return <ProductMiniCard key={idx} rawLine={line} />
        }

        // Cabeçalhos (### ou ##)
        if (line.startsWith('### ') || line.startsWith('## ')) {
          const title = line.replace(/^#{2,3}\s+/, '').replace(/\*\*/g, '')
          return (
            <div
              key={idx}
              className="flex items-center gap-2 pt-1 pb-0.5 border-b border-gray-200/80"
            >
              <span className="w-1.5 h-3.5 rounded-full bg-blue-950" />
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-950">
                {title}
              </span>
            </div>
          )
        }

        // Bullet points comuns
        if (/^(\*|-|•)\s+/.test(line)) {
          const cleanItem = line.replace(/^(\*|-|•)\s+/, '')
          return (
            <div
              key={idx}
              className="flex items-start gap-2 bg-gray-50 border border-gray-200/70 rounded-xl px-3 py-2 text-[12px]"
            >
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
              <div className="flex-1 text-gray-700 leading-snug">
                {renderInlineFormatting(cleanItem)}
              </div>
            </div>
          )
        }

        return (
          <p key={idx} className="text-[12px] text-gray-700 leading-relaxed">
            {renderInlineFormatting(line)}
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
        <div className="fixed bottom-20 right-5 z-50 w-[400px] sm:w-[450px] max-w-[calc(100vw-2rem)] h-[580px] max-h-[calc(100vh-6.5rem)] bg-white rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden">
          <div className="bg-gradient-to-r from-blue-950 to-slate-900 text-white px-4 py-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs font-extrabold flex items-center gap-2">
                <span>Assistente Prosperis</span>
                <span className="text-[10px] bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 px-2 py-0.5 rounded-full">
                  Copiloto de Estoque
                </span>
              </div>
              <p className="text-[11px] text-blue-200/90 mt-0.5">
                Ruptura preditiva, sugestões de compra e validades
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-blue-200 hover:text-white text-sm font-bold px-2 py-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F4F6F8]">
            {messages.length === 0 && (
              <div className="space-y-3">
                <div className="bg-white border border-gray-200 rounded-2xl p-3.5 text-xs text-gray-700 shadow-2xs leading-relaxed">
                  Olá! Sou o <strong className="text-gray-900">Assistente Prosperis</strong>. Já analisei seu estoque, velocidade de vendas (CMD) e datas de validade. Escolha uma consulta rápida abaixo ou digite sua dúvida:
                </div>
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-1">
                    Consultas rápidas
                  </p>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="block w-full text-left text-[11.5px] font-medium bg-white hover:bg-emerald-50 text-gray-800 border border-gray-200 hover:border-emerald-400 rounded-xl px-3 py-2 transition-all cursor-pointer shadow-2xs"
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
                    <div className="w-full rounded-2xl rounded-bl-sm p-3 bg-white border border-gray-200/90 shadow-2xs">
                      <FormattedAssistantMessage content={m.content} />
                      {m.channel === 'whatsapp' && (
                        <div className="text-[9px] text-gray-400 mt-2 pt-1 border-t border-gray-100">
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
                <div className="bg-white border border-gray-200 rounded-2xl px-3.5 py-2.5 text-xs text-gray-500 flex items-center gap-2 shadow-2xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                  Analisando inventário...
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
              placeholder="Pergunte sobre estoque, pedidos ou validades..."
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs outline-none focus:border-emerald-700"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl text-xs cursor-pointer transition-colors"
            >
              Enviar
            </button>
          </form>
        </div>
      )}
    </>
  )
}
