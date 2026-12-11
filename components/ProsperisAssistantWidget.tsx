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

interface ParsedCard {
  rank: string
  status: string
  title: string
  metrics: Array<{ label: string; value: string }>
  expiryAlert?: string
}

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

function ProductCard({ card }: { card: ParsedCard }) {
  const isCritical = /cr[ií]tico|zerado/i.test(card.status)
  const isAttention = /aten[cç][aã]o/i.test(card.status)

  const badgeStyle = isCritical
    ? 'bg-red-600 text-white'
    : isAttention
    ? 'bg-amber-500 text-white'
    : 'bg-blue-950 text-white'

  const borderStyle = isCritical
    ? 'border-red-200 bg-red-50/30'
    : isAttention
    ? 'border-amber-200 bg-amber-50/30'
    : 'border-gray-200 bg-white'

  return (
    <div className={`rounded-xl border p-3 shadow-2xs ${borderStyle}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <span
            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md shrink-0 mt-0.5 ${badgeStyle}`}
          >
            {card.rank}
          </span>
          <h4 className="text-[12px] font-bold text-gray-900 leading-snug">
            {card.title}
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
          {card.status}
        </span>
      </div>

      {card.metrics.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5 mt-2.5">
          {card.metrics.map((m, idx) => {
            const isBuyNow = /comprar hoje/i.test(m.value)
            const isQty = /^\+\d+/.test(m.value)
            return (
              <div
                key={idx}
                className="bg-white border border-gray-200/80 rounded-lg px-2.5 py-1.5"
              >
                <div className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">
                  {m.label}
                </div>
                <div
                  className={`text-[11px] font-bold mt-0.5 ${
                    isBuyNow
                      ? 'text-red-700'
                      : isQty
                      ? 'text-emerald-700'
                      : 'text-gray-800'
                  }`}
                >
                  {m.value}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {card.expiryAlert && (
        <div className="mt-2 text-[10.5px] font-semibold text-amber-900 bg-amber-100/80 border border-amber-200 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
          <span>⚠️</span>
          <span>{card.expiryAlert}</span>
        </div>
      )}
    </div>
  )
}

type RenderBlock =
  | { type: 'heading'; text: string }
  | { type: 'card'; card: ParsedCard }
  | { type: 'bullet'; text: string }
  | { type: 'paragraph'; text: string }

function parseMessageBlocks(content: string): RenderBlock[] {
  const rawLines = content.split('\n').map((l) => l.trim()).filter(Boolean)
  const blocks: RenderBlock[] = []

  let i = 0
  while (i < rawLines.length) {
    const line = rawLines[i]

    // 1. Formato estruturado em linha única (- ITEM | #1 | Crítico | ...)
    if (/^-\s*ITEM\s*\|/i.test(line)) {
      const cols = line
        .replace(/^-\s*ITEM\s*\|\s*/i, '')
        .split('|')
        .map((c) => c.trim())
      const rank = cols[0] || '#1'
      const status = cols[1] || 'Crítico'
      const title = cols[2] || ''
      const rest = cols.slice(3).filter((c) => !/^validade:\s*ok$/i.test(c))
      const expiryRaw = rest.find((c) => /vence|vencido|validade/i.test(c))
      const metrics = rest
        .filter((c) => !/vence|vencido|validade/i.test(c))
        .map((c) => {
          const [k, ...v] = c.split(':')
          return { label: k.trim(), value: v.join(':').trim() }
        })

      blocks.push({
        type: 'card',
        card: {
          rank,
          status,
          title,
          metrics,
          expiryAlert: expiryRaw?.replace(/^validade:\s*/i, ''),
        },
      })
      i++
      continue
    }

    // 2. Formato agrupado multi-linha (#1 | Crítico - Nome ... seguido de Estoque:, Ruptura:, etc.)
    const cleanBullet = line.replace(/^(\*|-|•)\s+/, '').replace(/\*\*/g, '')
    const headerMatch = cleanBullet.match(/^(#\d+|Sem Rank)\s*\|\s*([^-\n]+?)\s*-\s*(.+)$/i)
    if (headerMatch) {
      const rank = headerMatch[1].trim()
      const status = headerMatch[2].trim()
      let title = headerMatch[3].trim()
      let expiryAlert: string | undefined

      const expInTitle = title.match(/\((?:Alerta de validade:\s*)?([^)]*(?:Vence|Vencido)[^)]*)\)/i)
      if (expInTitle) {
        expiryAlert = expInTitle[1].trim()
        title = title.replace(expInTitle[0], '').replace(/\*+/g, '').trim()
      }

      const metrics: Array<{ label: string; value: string }> = []
      let j = i + 1
      while (j < rawLines.length) {
        const sub = rawLines[j].replace(/^(\*|-|•)\s+/, '').replace(/\*\*/g, '').trim()
        if (/^(Estoque|Ruptura(?: em dias)?|Quando pedir|Pedir|Sugest[ãa]o(?: de compra)?|CMD):/i.test(sub)) {
          const [k, ...v] = sub.split(':')
          const shortLabel = k
            .replace(/Ruptura em dias/i, 'Ruptura')
            .replace(/Sugest[ãa]o de compra/i, 'Sugestão')
            .replace(/Quando pedir/i, 'Pedir')
            .trim()
          metrics.push({ label: shortLabel, value: v.join(':').trim() })
          j++
        } else {
          break
        }
      }

      blocks.push({
        type: 'card',
        card: { rank, status, title, metrics, expiryAlert },
      })
      i = j
      continue
    }

    // 3. Título (### ou ##)
    if (line.startsWith('### ') || line.startsWith('## ')) {
      blocks.push({
        type: 'heading',
        text: line.replace(/^#{2,3}\s+/, '').replace(/\*\*/g, ''),
      })
      i++
      continue
    }

    // 4. Bullet simples
    if (/^(\*|-|•)\s+/.test(line)) {
      blocks.push({
        type: 'bullet',
        text: line.replace(/^(\*|-|•)\s+/, ''),
      })
      i++
      continue
    }

    // 5. Parágrafo
    blocks.push({ type: 'paragraph', text: line })
    i++
  }

  return blocks
}

function FormattedAssistantMessage({ content }: { content: string }) {
  const blocks = parseMessageBlocks(content)

  return (
    <div className="space-y-2.5 text-[12.5px] leading-relaxed text-gray-700">
      {blocks.map((b, idx) => {
        if (b.type === 'heading') {
          return (
            <div
              key={idx}
              className="flex items-center gap-2 pt-1 pb-1 border-b border-gray-200"
            >
              <span className="w-1.5 h-3.5 rounded-full bg-blue-950" />
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-950">
                {b.text}
              </span>
            </div>
          )
        }
        if (b.type === 'card') {
          return <ProductCard key={idx} card={b.card} />
        }
        if (b.type === 'bullet') {
          return (
            <div
              key={idx}
              className="flex items-start gap-2 bg-gray-50 border border-gray-200/70 rounded-xl px-3 py-2 text-[12px]"
            >
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
              <div className="flex-1 text-gray-700 leading-snug">
                {renderInlineFormatting(b.text)}
              </div>
            </div>
          )
        }
        return (
          <p key={idx} className="text-[12px] text-gray-700 leading-relaxed">
            {renderInlineFormatting(b.text)}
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
  const [billingLocked, setBillingLocked] = useState(false)
  const [activeSimCtx, setActiveSimCtx] = useState<{ simulationId: string; simulationTitle: string; leadTime: number }>({
    simulationId: "all",
    simulationTitle: "Mais recente",
    leadTime: 5,
  })
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("prosperis_active_sim_ctx");
      if (saved) setActiveSimCtx(JSON.parse(saved));
    } catch {}
    const onCtx = (e: any) => {
      if (e?.detail) setActiveSimCtx(e.detail);
    };
    try {
      setBillingLocked(sessionStorage.getItem("prosperis_billing_blocked") === "1");
    } catch {}
    const onLock = (e: any) => setBillingLocked(Boolean(e?.detail?.blocked));
    window.addEventListener("prosperis:billing-lock", onLock);
    window.addEventListener("prosperis:sim-context", onCtx);
    return () => window.removeEventListener("prosperis:sim-context", onCtx);
  }, []);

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

  if ((pathname === '/' && !hasClientSession) || billingLocked) {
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
        body: JSON.stringify({
          message: content,
          simulationId: activeSimCtx.simulationId,
          leadTime: activeSimCtx.leadTime,
        }),
      })
      const data = await res.json()
      if (res.ok && data?.message) {
        setMessages((prev) => [...prev, data.message])
        window.dispatchEvent(new Event("prosperis:quota-updated"))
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
                Analisando: <strong className="text-white">{activeSimCtx.simulationTitle}</strong> • Lead time: {activeSimCtx.leadTime}d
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
