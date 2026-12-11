import ProsperisAssistantWidget from "../components/ProsperisAssistantWidget"
import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Prosperis | Gestão Preditiva de Estoque e Compras Inteligentes',
  description:
    'Plataforma SaaS de gestão preditiva de estoque, previsão de ruptura, controle de lotes e validade e sugestão automática de compras para agropecuárias, pet shops e varejo.',
  keywords: [
    'gestão de estoque',
    'previsão de demanda',
    'controle de estoque agropecuária',
    'sistema para pet shop',
    'previsão de ruptura de estoque',
    'sugestão de compras',
    'Prosperis',
  ],
  robots: {
    index: true,
    follow: true,
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Prosperis',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    description:
      'Sistema de gestão preditiva de estoque, análise quinzenal de vendas, controle de validade e recomendação automática de compras.',
    offers: {
      '@type': 'Offer',
      price: '97.00',
      priceCurrency: 'BRL',
    },
  }

  return (
    <html lang="pt-BR">
      <body className="bg-[#F8F9FA] text-[#1A1A1A] antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
        <ProsperisAssistantWidget />
      </body>
    </html>
  )
}
