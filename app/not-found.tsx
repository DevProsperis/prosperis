export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col justify-center items-center p-6 bg-[#F8F9FA] text-[#1A1A1A]">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 max-w-md w-full text-center space-y-4">
        <span className="inline-block text-xs font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-800 px-3 py-1 rounded-full">
          Erro 404
        </span>
        <h1 className="text-xl font-extrabold text-gray-900">Página não encontrada</h1>
        <p className="text-xs text-gray-500">
          O endereço acessado não existe ou foi movido.
        </p>
        <div className="pt-2">
          <a
            href="/"
            className="inline-block bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2.5 px-5 rounded-xl text-xs"
          >
            Voltar para o Prosperis
          </a>
        </div>
      </div>
    </main>
  )
}
