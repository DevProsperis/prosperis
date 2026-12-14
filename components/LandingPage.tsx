'use client'

import React, { useEffect, useState } from 'react'
import { ProsperisLogo } from './ProsperisLogo'

interface LandingPageProps {
  onGoogleLogin: () => void
  authLoading?: boolean
  authError?: string
}

const CAROUSEL_IMAGES = [
  "/carousel/1.jpeg",
  "/carousel/2.jpeg"
]

interface ChatMessage {
  sender: 'bot' | 'user'
  text: string
  showWhatsapp?: boolean
}

const FAQ_PRESETS = [
  {
    q: 'Como o Prosperis funciona na prática?',
    a: 'Você importa sua planilha de produtos e histórico de vendas (CSV ou Excel). Nossa IA calcula o Consumo Médio Diário (CMD), cruza com o prazo de entrega do fornecedor e a sua frequência de compras, e mostra exatamente o que pedir hoje para não faltar produto na prateleira nem deixar dinheiro parado.',
  },
  {
    q: 'Quais são os planos e valores?',
    a: 'Temos 3 planos mensais sem fidelidade: Basic (R$ 49,90/mês — até 4 simulações e 150 produtos/simulação), Pro (R$ 59,90/mês — até 20 simulações, 500 produtos/simulação e Assistente IA) e Avançado (R$ 69,90/mês — simulações e produtos ilimitados + Assistente IA completo). Novos cadastros ganham 7 dias grátis para testar.',
  },
  {
    q: 'Como funciona a cobrança mensal?',
    a: 'A assinatura funciona no modelo pré-pago por mês corrente: ao ativar seu plano, você paga o valor referente ao mês em que vai utilizar o sistema até o final do mês, com total transparência e sem contratos presos.',
  },
  {
    q: 'Preciso instalar algum programa no computador?',
    a: 'Não! O Prosperis funciona 100% online no navegador do computador ou celular. Basta entrar com sua conta Google, cadastrar sua loja e importar sua primeira planilha.',
  },
]

export function LandingPage({ onGoogleLogin, authLoading = false, authError = '' }: LandingPageProps) {
  const [slideIdx, setSlideIdx] = useState(0)
  const [activeInfoModal, setActiveInfoModal] = useState<'sobre' | 'funcionalidades' | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      sender: 'bot',
      text: 'Olá! Sou o assistente de atendimento do Prosperis. Escolha uma dúvida abaixo ou escreva sua pergunta sobre o sistema e os planos:',
    },
  ])

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % CAROUSEL_IMAGES.length)
    }, 4200)
    return () => clearInterval(timer)
  }, [])

  const handleAskQuestion = (questionText: string, predefinedAnswer?: string) => {
    const trimmed = questionText.trim()
    if (!trimmed) return

    let answer = predefinedAnswer
    let showWhatsapp = false

    if (!answer) {
      const lower = trimmed.toLowerCase()
      if (/plano|pre[cç]o|valor|quanto|mensalidade|basic|pro|avan[cç]ado/.test(lower)) {
        answer = FAQ_PRESETS[1].a
      } else if (/como funciona|faz|planilha|estoque|ruptura|pedido|whatsapp/.test(lower)) {
        answer = FAQ_PRESETS[0].a
      } else if (/pagar|pagamento|cobran[cç]a|pix|cart[aã]o|teste|gr[aá]tis/.test(lower)) {
        answer = FAQ_PRESETS[2].a
      } else {
        answer =
          'Posso te explicar sobre nossas funcionalidades, planos (Basic, Pro e Avançado) e como começar seu teste grátis. Se preferir atendimento direto com o responsável pelo Prosperis, clique no botão abaixo para falar no WhatsApp.'
        showWhatsapp = true
      }
    }

    setMessages((prev) => [
      ...prev,
      { sender: 'user', text: trimmed },
      { sender: 'bot', text: answer!, showWhatsapp },
    ])
    setChatInput('')
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-gray-900 flex flex-col">
      {/* Cabeçalho Minimalista */}
      <header className="w-full bg-white border-b border-gray-200/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActiveInfoModal(null)}
            className="cursor-pointer focus:outline-none"
          >
            <ProsperisLogo size="md" showTag tagText="SaaS Preditivo" />
          </button>

          <nav className="flex items-center gap-5 sm:gap-8 text-xs sm:text-sm font-semibold text-gray-600">
            <button
              type="button"
              onClick={() => setActiveInfoModal('sobre')}
              className="hover:text-emerald-900 transition cursor-pointer"
            >
              Sobre Nós
            </button>
            <button
              type="button"
              onClick={() => setActiveInfoModal('funcionalidades')}
              className="hover:text-emerald-900 transition cursor-pointer"
            >
              Funcionalidades
            </button>
            <a
              href="#planos"
              onClick={() => setActiveInfoModal(null)}
              className="hover:text-emerald-900 transition"
            >
              Planos
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-800 shadow-2xs transition cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
            <span>Dúvidas? Fale Conosco</span>
          </button>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-5 sm:px-8 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Coluna Esquerda: Proposta de Valor + Carrossel Automático Limpo */}
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-900 text-[11px] font-bold tracking-wide uppercase">
            <span>✦ Inteligência Artificial Preditiva</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-emerald-950 leading-[1.12] tracking-tight">
              Previsão de Estoque Inteligente para Pequenos Varejos.
            </h1>
            <p className="text-sm sm:text-base text-gray-600 leading-relaxed max-w-xl">
              Evite rupturas de estoque, reduza capital parado e automatize suas ordens de compra com IA adaptada ao dia a dia do comércio local.
            </p>
          </div>

          {/* Carrossel Automático Sem Legendas ou Setas */}
          <div className="relative w-full h-64 sm:h-76 rounded-2xl overflow-hidden shadow-md border border-gray-200/80 bg-gray-100">
            {CAROUSEL_IMAGES.map((src, idx) => (
              <img
                key={src}
                src={src}
                alt="Atendimento e gestão em pequeno varejo"
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${
                  idx === slideIdx ? 'opacity-100' : 'opacity-0'
                }`}
              />
            ))}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/25 backdrop-blur-xs px-2.5 py-1 rounded-full">
              {CAROUSEL_IMAGES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Imagem ${idx + 1}`}
                  onClick={() => setSlideIdx(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === slideIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/60'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-gray-700 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-emerald-700 font-bold">✓</span> Menos rupturas na prateleira
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-emerald-700 font-bold">✓</span> Ordens via PDF e WhatsApp
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-emerald-700 font-bold">✓</span> Sem contratos presos
            </span>
          </div>
        </div>

        {/* Coluna Direita: Card de Login + Planos */}
        <div id="planos" className="lg:col-span-6">
          <div className="bg-white rounded-3xl border border-gray-200/90 shadow-xl shadow-gray-200/40 p-6 sm:p-8 space-y-6">
            <div className="text-center space-y-1.5">
              <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight">Acesse o Prosperis</h2>
              <p className="text-xs sm:text-sm text-gray-500">
                Entre em segundos com sua conta Google para gerenciar sua loja
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold text-center">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={authLoading}
              className="w-full py-3.5 px-5 rounded-xl border border-gray-300 bg-white hover:bg-gray-50 active:scale-[0.99] transition flex items-center justify-center gap-3 text-sm font-bold text-gray-800 shadow-2xs cursor-pointer disabled:opacity-60"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{authLoading ? 'Conectando ao Google...' : 'Continuar com Google'}</span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-gray-200 w-full" />
              <span className="bg-white px-3 text-[11px] font-semibold text-gray-400 whitespace-nowrap">
                Planos disponíveis após o login
              </span>
              <div className="border-t border-gray-200 w-full" />
            </div>

            <div className="space-y-3">
              <h3 className="text-center text-xs sm:text-sm font-extrabold text-gray-800">
                Escolha seu plano para começar (Mês Corrente)
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Basic */}
                <div className="rounded-2xl border border-gray-200 p-4 flex flex-col justify-between bg-white hover:border-emerald-300 transition">
                  <div>
                    <div className="text-xs font-extrabold text-gray-900">Basic</div>
                    <div className="mt-1 flex items-baseline gap-0.5">
                      <span className="text-lg font-extrabold text-gray-950">R$ 49,90</span>
                      <span className="text-[10px] text-gray-500">/mês</span>
                    </div>
                    <p className="text-[10px] text-gray-500 mt-1">Para lojas de bairro</p>
                    <ul className="mt-3 space-y-1.5 text-[11px] text-gray-700">
                      <li>✓ 4 simulações/mês</li>
                      <li>✓ Até 150 produtos/sim</li>
                    </ul>
                  </div>
                </div>

                {/* Pro */}
                <div className="rounded-2xl border-2 border-emerald-700 p-4 flex flex-col justify-between bg-emerald-50/25 relative">
                  <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-emerald-800 text-white text-[9px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full whitespace-nowrap">
                    Mais Escolhido
                  </span>
                  <div>
                    <div className="text-xs font-extrabold text-emerald-950">Pro</div>
                    <div className="mt-1 flex items-baseline gap-0.5">
                      <span className="text-lg font-extrabold text-emerald-950">R$ 59,90</span>
                      <span className="text-[10px] text-gray-600">/mês</span>
                    </div>
                    <p className="text-[10px] text-gray-600 mt-1">Agropecuárias e pet shops</p>
                    <ul className="mt-3 space-y-1.5 text-[11px] text-gray-800 font-medium">
                      <li>✓ 20 simulações/mês</li>
                      <li>✓ Até 500 produtos/sim</li>
                      <li>✓ Assistente IA incluso</li>
                    </ul>
                  </div>
                </div>

                {/* Avançado */}
                <div className="rounded-2xl border border-gray-200 p-4 flex flex-col justify-between bg-white hover:border-emerald-300 transition">
                  <div>
                    <div className="text-xs font-extrabold text-gray-900">Avançado</div>
                    <div className="mt-1 flex items-baseline gap-0.5">
                      <span className="text-lg font-extrabold text-gray-950">R$ 69,90</span>
                      <span className="text-[10px] text-gray-500">/mês</span>
                    </div>
                    <p className="text-[10px] text-gray-500 mt-1">Operações de alto giro</p>
                    <ul className="mt-3 space-y-1.5 text-[11px] text-gray-700">
                      <li>✓ Simulações ilimitadas</li>
                      <li>✓ Produtos ilimitados</li>
                      <li>✓ Assistente IA ilimitado</li>
                    </ul>
                  </div>
                </div>
              </div>

              <p className="text-center text-[11px] text-gray-500 pt-1">
                Teste gratuito de 7 dias válido para o primeiro cadastro.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Modal Sobre Nós / Funcionalidades */}
      {activeInfoModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <ProsperisLogo size="sm" />
              <button
                type="button"
                onClick={() => setActiveInfoModal(null)}
                className="text-gray-400 hover:text-gray-800 font-bold text-sm px-2.5 py-1 rounded-lg hover:bg-gray-100 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {activeInfoModal === 'sobre' ? (
              <div className="space-y-5 text-xs sm:text-sm text-gray-700 leading-relaxed">
                <div>
                  <h3 className="text-lg font-extrabold text-emerald-950 mb-1.5">Como surgiu a ideia</h3>
                  <p>
                    O Prosperis nasceu a partir de um projeto de pesquisa universitário dedicado a investigar como o varejo local gerencia seus estoques e planeja suas compras. Durante o estudo, observamos de perto um gargalo recorrente: enquanto grandes redes já utilizam modelos avançados para prever demanda, muitos lojistas ainda enfrentam rupturas de prateleira ou capital parado por dependerem apenas de controles manuais e da intuição para repor mercadorias. Ao identificar essa oportunidade clara de melhoria, transformamos a pesquisa aplicada em uma plataforma prática, acessível e desenvolvida para levar inteligência preditiva de verdade ao dia a dia do comércio.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100">
                    <h4 className="font-extrabold text-emerald-950 mb-1">Missão</h4>
                    <p className="text-xs text-gray-700">
                      Capacitar varejistas com inteligência preditiva acessível e prática, transformando dados de vendas em decisões seguras de compra para evitar rupturas e maximizar a rentabilidade do estoque.
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-100">
                    <h4 className="font-extrabold text-amber-950 mb-1">Visão</h4>
                    <p className="text-xs text-gray-700">
                      Ser a principal plataforma de inteligência de compras e gestão preditiva para o varejo agropecuário e pet no Brasil, reconhecida pela simplicidade de uso e pelo impacto real no lucro dos lojistas.
                    </p>
                  </div>
                </div>

                <div>
                  <h4 className="font-extrabold text-gray-900 mb-2">Nossos Valores</h4>
                  <ul className="space-y-2 text-xs">
                    <li>
                      <strong className="text-emerald-950">Simplicidade que gera resultado:</strong> Tecnologia avançada só faz sentido quando é fácil de usar no dia a dia da loja.
                    </li>
                    <li>
                      <strong className="text-emerald-950">Decisões guiadas por dados:</strong> Substituir o &ldquo;achismo&rdquo; por previsões claras de giro, cobertura e prazo de entrega.
                    </li>
                    <li>
                      <strong className="text-emerald-950">Foco no lojista:</strong> Cada recurso é desenhado para economizar tempo no balcão e proteger o fluxo de caixa do cliente.
                    </li>
                    <li>
                      <strong className="text-emerald-950">Evolução contínua com rigor técnico:</strong> Unir conhecimento acadêmico e prática de mercado para entregar uma ferramenta confiável, ética e em constante aprimoramento.
                    </li>
                  </ul>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs sm:text-sm text-gray-700">
                <h3 className="text-lg font-extrabold text-emerald-950">Funcionalidades do Prosperis</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl border border-gray-200 bg-gray-50/60">
                    <div className="font-extrabold text-gray-900 mb-1">Previsão de Ruptura e CMD</div>
                    <p className="text-xs text-gray-600">
                      Calcula automaticamente o consumo diário de cada SKU e aponta exatamente em quantos dias o estoque vai acabar.
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl border border-gray-200 bg-gray-50/60">
                    <div className="font-extrabold text-gray-900 mb-1">Lead Time &amp; Ciclo de Compra</div>
                    <p className="text-xs text-gray-600">
                      Ajusta a quantidade sugerida conforme o prazo de entrega do fornecedor e sua frequência de pedidos (semanal, quinzenal, mensal ou personalizada).
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl border border-gray-200 bg-gray-50/60">
                    <div className="font-extrabold text-gray-900 mb-1">Ordem de Compra PDF e WhatsApp</div>
                    <p className="text-xs text-gray-600">
                      Gera pedidos prontos para envio aos representantes com opção de ocultar o estoque atual na negociação.
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl border border-gray-200 bg-gray-50/60">
                    <div className="font-extrabold text-gray-900 mb-1">Assistente IA de Compras</div>
                    <p className="text-xs text-gray-600">
                      Analisa sua simulação ativa em linguagem natural para priorizar urgências e evitar capital imobilizado.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setActiveInfoModal(null)
                  onGoogleLogin()
                }}
                className="bg-emerald-900 hover:bg-emerald-950 text-white font-bold text-xs px-5 py-2.5 rounded-xl cursor-pointer"
              >
                Começar Agora com Google
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Botão Flutuante e Janela de Chatbot de Dúvidas */}
      <div className="fixed bottom-5 right-5 z-40">
        {chatOpen ? (
          <div className="w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col">
            <div className="bg-emerald-950 text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-xs font-extrabold">Dúvidas sobre o Prosperis</span>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="text-white/80 hover:text-white text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 max-h-72 overflow-y-auto space-y-2.5 bg-gray-50 text-xs">
              {messages.map((m, i) => (
                <div key={i} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`px-3 py-2 rounded-2xl max-w-[88%] leading-relaxed ${
                      m.sender === 'user'
                        ? 'bg-emerald-800 text-white rounded-br-none'
                        : 'bg-white border border-gray-200 text-gray-800 rounded-bl-none'
                    }`}
                  >
                    {m.text}
                  </div>
                  {m.showWhatsapp && (
                    <a
                      href="https://wa.me/5551998048633?text=Ol%C3%A1!%20Tenho%20uma%20d%C3%BAvida%20sobre%20o%20Prosperis."
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-xl text-[11px]"
                    >
                      <span>Falar no WhatsApp (51 99804-8633)</span>
                    </a>
                  )}
                </div>
              ))}
            </div>

            <div className="px-3 py-2 bg-white border-t border-gray-100 flex flex-wrap gap-1.5">
              {FAQ_PRESETS.slice(0, 3).map((item) => (
                <button
                  key={item.q}
                  type="button"
                  onClick={() => handleAskQuestion(item.q, item.a)}
                  className="text-[10px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-2.5 py-1 rounded-lg border border-emerald-200/70 text-left cursor-pointer"
                >
                  {item.q}
                </button>
              ))}
              <a
                href="https://wa.me/5551998048633?text=Ol%C3%A1!%20Gostaria%20de%20tirar%20uma%20d%C3%BAvida%20sobre%20o%20Prosperis."
                target="_blank"
                rel="noreferrer"
                className="text-[10px] font-bold bg-gray-100 hover:bg-gray-200 text-gray-800 px-2.5 py-1 rounded-lg"
              >
                WhatsApp Direto ↗
              </a>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleAskQuestion(chatInput)
              }}
              className="p-2.5 bg-white border-t border-gray-200 flex gap-1.5"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Digite sua dúvida..."
                className="flex-1 text-xs px-3 py-2 rounded-xl border border-gray-300 focus:outline-none focus:border-emerald-700"
              />
              <button
                type="submit"
                className="bg-emerald-900 hover:bg-emerald-950 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer"
              >
                Enviar
              </button>
            </form>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="bg-emerald-950 hover:bg-emerald-900 text-white font-bold text-xs px-4 py-3 rounded-full shadow-lg flex items-center gap-2 cursor-pointer"
          >
            <span>💬 Dúvidas? Pergunte aqui</span>
          </button>
        )}
      </div>
      {/* Rodapé discreto */}
      <footer className="max-w-6xl mx-auto px-6 mt-12 pt-5 pb-6 border-t border-gray-200/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-gray-400">
        <span>© {new Date().getFullYear()} Prosperis • Inteligência Preditiva de Estoque</span>
        <a
          href="/admin"
          className="text-gray-400 hover:text-gray-600 transition underline-offset-2 hover:underline"
        >
          Acesso Administrativo
        </a>
      </footer>

    </div>
  )
}
