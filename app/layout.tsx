import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Prosperis | Gestão Preditiva de Estoque',
  description: 'Plataforma de gestão de estoque e análise preditiva para agropecuárias e pet shops.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="bg-[#F8F9FA] text-[#1A1A1A] antialiased">{children}</body>
    </html>
  )
}
