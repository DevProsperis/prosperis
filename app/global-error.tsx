'use client'

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="pt-BR">
      <body className="bg-[#F8F9FA] text-[#1A1A1A] flex items-center justify-center min-h-screen p-6">
        <div className="bg-white rounded-2xl border border-gray-200 p-8 max-w-md w-full text-center space-y-4">
          <h2 className="text-lg font-extrabold text-gray-900">Algo deu errado</h2>
          <p className="text-xs text-gray-500">Ocorreu um erro inesperado ao carregar a página.</p>
          <button
            type="button"
            onClick={() => reset()}
            className="bg-emerald-700 text-white font-semibold py-2.5 px-5 rounded-xl text-xs cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      </body>
    </html>
  )
}
