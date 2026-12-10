import './globals.css'
import type { Metadata } from 'next'

const rawSiteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://prosperis.vercel.app').trim()
const siteUrl =
  rawSiteUrl.startsWith('http://') || rawSiteUrl.startsWith('https://')
    ? rawSiteUrl.replace(/\/+$/, '')
    : `https://${rawSiteUrl.replace(/\/+$/, '')}`

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'Prosperis | Gestão Preditiva de Estoque e Compras Inteligentes',
    template: '%s | Prosperis',
  },
  description:
    'Plataforma SaaS de gestão preditiva de estoque, previsão de ruptura, controle de lotes e validade e sugestão automática de compras para agropecuárias, pet shops e varejo.',
  keywords: [
    'gestão de estoque',
    'previsão de demanda',
    'controle de estoque agropecuária',
    'sistema para pet shop',
    'previsão de ruptura de estoque',
    'sugestão de compras',
    'controle de validade e lotes',
    'Prosperis',
  ],
  authors: [{ name: 'Prosperis Tecnologia' }],
  creator: 'Prosperis Tecnologia',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    url: siteUrl,
    siteName: 'Prosperis',
    title: 'Prosperis | Gestão Preditiva de Estoque e Compras Inteligentes',
    description:
      'Evite ruptura de estoque e capital parado. Calcule consumo médio diário, datas exatas de pedido e controle lotes com inteligência preditiva.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Prosperis | Gestão Preditiva de Estoque',
    description:
      'Previsão de ruptura, controle de validade e plano inteligente de compras para agropecuárias e varejo.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
    },
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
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
      </body>
    </html>
  )
}
