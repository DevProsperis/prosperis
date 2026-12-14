import { NextResponse } from 'next/server'
import { verifyAdminRequest } from '../../../../lib/supabaseAdmin'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(req: Request) {
  try {
    const ctx = await verifyAdminRequest(req)
    if (!ctx) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 })
    const { admin } = ctx

    const { searchParams } = new URL(req.url)
    const currentYear = new Date().getFullYear()
    const yearParam = Number(searchParams.get('year')) || currentYear
    const monthParam = searchParams.get('month') || 'all' // 'all' ou '01'..'12'
    const statusParam = searchParams.get('status') || 'all' // 'all' | 'paid' | 'open' | 'overdue' | 'waived'
    const basisParam = searchParams.get('basis') || 'reference' // 'reference' (competência) | 'payment_date' (data do pagamento)

    const [
      { data: payments, error: payErr },
      { data: stores },
      { data: profiles },
      { data: authUsersData },
    ] = await Promise.all([
      admin.from('payment_transactions').select('*').order('due_date', { ascending: false }),
      admin.from('stores').select('id, name, cnpj, user_id'),
      admin.from('profiles').select('id, store_id, full_name, email'),
      admin.auth.admin.listUsers({ perPage: 1000 }),
    ])

    if (payErr) {
      return NextResponse.json({ error: payErr.message }, { status: 500 })
    }

    const allPayments = payments || []
    const allStores = stores || []
    const allProfiles = profiles || []
    const allUsers = authUsersData?.users || []
    const todayStr = new Date().toISOString().split('T')[0]

    // Enriquece cada transação com dados da loja e do cliente
    const enriched = allPayments.map((tx: any) => {
      const store = allStores.find((s: any) => s.id === tx.store_id) || null
      const profile =
        allProfiles.find((p: any) => p.store_id === tx.store_id) ||
        (store?.user_id ? allProfiles.find((p: any) => p.id === store.user_id) : null)
      const authUser = store?.user_id
        ? allUsers.find((u: any) => u.id === store.user_id)
        : null

      const clientName =
        profile?.full_name ||
        authUser?.user_metadata?.full_name ||
        authUser?.email?.split('@')[0] ||
        'Cliente'
      const clientEmail = profile?.email || authUser?.email || ''
      const userId = store?.user_id || profile?.id || null

      const isOverdue = tx.status === 'open' && Boolean(tx.due_date && tx.due_date < todayStr)
      const computedStatus = isOverdue ? 'overdue' : tx.status

      // Define ano/mês conforme critério (Competência ou Data Efetiva de Pagamento)
      let effectiveYear = ''
      let effectiveMonth = ''
      if (basisParam === 'payment_date' && tx.paid_at) {
        const paidIso = String(tx.paid_at).split('T')[0]
        const [py, pm] = paidIso.split('-')
        effectiveYear = py || ''
        effectiveMonth = pm || ''
      } else if (tx.reference_month && tx.reference_month.includes('-')) {
        const [ry, rm] = tx.reference_month.split('-')
        effectiveYear = ry || ''
        effectiveMonth = rm || ''
      } else if (tx.due_date) {
        const [dy, dm] = String(tx.due_date).split('-')
        effectiveYear = dy || ''
        effectiveMonth = dm || ''
      }

      return {
        ...tx,
        store_name: store?.name || 'Estabelecimento não vinculado',
        store_cnpj: store?.cnpj || '',
        client_name: clientName,
        client_email: clientEmail,
        user_id: userId,
        computed_status: computedStatus,
        effective_year: effectiveYear,
        effective_month: effectiveMonth,
      }
    })

    // Filtra pelo ano selecionado
    const yearTransactions = enriched.filter((tx: any) => Number(tx.effective_year) === yearParam)

    // Monta resumo consolidado dos 12 meses do ano selecionado
    const monthlySummary = Array.from({ length: 12 }, (_, idx) => {
      const mStr = String(idx + 1).padStart(2, '0')
      const monthRows = yearTransactions.filter((tx: any) => tx.effective_month === mStr)

      let received = 0
      let receivedCount = 0
      let openAmount = 0
      let openCount = 0
      let overdueAmount = 0
      let overdueCount = 0
      let waivedCount = 0

      for (const r of monthRows) {
        const amt = Number(r.amount || 0)
        if (r.computed_status === 'paid') {
          received += amt
          receivedCount++
        } else if (r.computed_status === 'overdue') {
          overdueAmount += amt
          overdueCount++
        } else if (r.computed_status === 'open') {
          openAmount += amt
          openCount++
        } else if (r.computed_status === 'waived') {
          waivedCount++
        }
      }

      return {
        month: mStr,
        received: Number(received.toFixed(2)),
        receivedCount,
        openAmount: Number(openAmount.toFixed(2)),
        openCount,
        overdueAmount: Number(overdueAmount.toFixed(2)),
        overdueCount,
        waivedCount,
        expectedTotal: Number((received + openAmount + overdueAmount).toFixed(2)),
      }
    })

    // Aplica filtros de mês e status para o extrato detalhado e KPIs do recorte
    const filtered = yearTransactions
      .filter((tx: any) => (monthParam === 'all' ? true : tx.effective_month === monthParam))
      .filter((tx: any) => (statusParam === 'all' ? true : tx.computed_status === statusParam))
      .sort((a: any, b: any) => {
        const dA = a.paid_at || a.due_date || a.created_at || ''
        const dB = b.paid_at || b.due_date || b.created_at || ''
        return dB.localeCompare(dA)
      })

    let totalReceived = 0
    let receivedCount = 0
    let mpAutoReceived = 0
    let manualReceived = 0
    let totalOpen = 0
    let openCount = 0
    let totalOverdue = 0
    let overdueCount = 0

    for (const tx of filtered) {
      const amt = Number(tx.amount || 0)
      if (tx.computed_status === 'paid') {
        totalReceived += amt
        receivedCount++
        if (tx.mp_payment_id || String(tx.payment_method || '').toLowerCase().includes('mercado pago')) {
          mpAutoReceived += amt
        } else {
          manualReceived += amt
        }
      } else if (tx.computed_status === 'overdue') {
        totalOverdue += amt
        overdueCount++
      } else if (tx.computed_status === 'open') {
        totalOpen += amt
        openCount++
      }
    }

    return NextResponse.json(
      {
        year: yearParam,
        month: monthParam,
        basis: basisParam,
        kpis: {
          totalReceived: Number(totalReceived.toFixed(2)),
          receivedCount,
          mpAutoReceived: Number(mpAutoReceived.toFixed(2)),
          manualReceived: Number(manualReceived.toFixed(2)),
          totalOpen: Number(totalOpen.toFixed(2)),
          openCount,
          totalOverdue: Number(totalOverdue.toFixed(2)),
          overdueCount,
          expectedTotal: Number((totalReceived + totalOpen + totalOverdue).toFixed(2)),
        },
        monthlySummary,
        transactions: filtered,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    )
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
