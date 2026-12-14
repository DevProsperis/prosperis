import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '../../../../lib/supabaseAdmin'
import { buildInventoryPrediction } from '../../../../lib/prediction'
import { resolvePlanRules } from '../../../../lib/plansConfig'
import { checkStoreBillingBlock } from '../../../../lib/billingGuard'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const admin = getSupabaseAdmin()
    const { data: { user }, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !user) return NextResponse.json({ error: 'Sessão inválida' }, { status: 401 })

    const body = await req.json()
    const { storeId, simId, simTitle, stockData = [], salesData = [] } = body

    if (!storeId) return NextResponse.json({ error: 'storeId obrigatório' }, { status: 400 })

    // Valida posse da loja pelo usuário autenticado (anti-IDOR)
    const { data: ownedStore } = await admin
      .from('stores')
      .select('id')
      .eq('id', storeId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!ownedStore) {
      return NextResponse.json({ error: 'Loja não autorizada para este usuário.' }, { status: 403 })
    }

    const billingCheck = await checkStoreBillingBlock(storeId)
    if (billingCheck.blocked) {
      return NextResponse.json({ error: billingCheck.reason }, { status: 403 })
    }
    if (stockData.length === 0 && salesData.length === 0) {
      return NextResponse.json({ error: 'Carregue pelo menos um ficheiro de estoque ou vendas.' }, { status: 400 })
    }
    if (stockData.length + salesData.length > 15000) {
      return NextResponse.json({ error: 'Limite máximo de 15.000 linhas por importação excedido.' }, { status: 413 })
    }

    // Verifica plano e limites
    const now = new Date()
    const monthStartIso = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()

    const [{ data: subscription }, { count: activeMonthSims }, { count: loggedMonthSims }] = await Promise.all([
      admin.from('subscriptions').select('plan_name').eq('store_id', storeId).maybeSingle(),
      admin
        .from('inventory_simulations')
        .select('*', { count: 'exact', head: true })
        .eq('store_id', storeId)
        .gte('created_at', monthStartIso),
      admin
        .from('usage_logs')
        .select('*', { count: 'exact', head: true })
        .eq('store_id', storeId)
        .eq('action_type', 'create_simulation')
        .gte('created_at', monthStartIso),
    ])
    const monthSimulations = Math.max(activeMonthSims || 0, loggedMonthSims || 0)

    const planRules = resolvePlanRules(subscription?.plan_name || 'Basic')

    const uniqueSkus = new Set<string>()
    stockData.forEach((r: any) => uniqueSkus.add(String(r.SKU || r.sku || r.Codigo || r.Produto || '')))
    salesData.forEach((r: any) => uniqueSkus.add(String(r.SKU || r.sku || r.Codigo || r.Produto || '')))

    if (!planRules.isUnlimitedProducts && uniqueSkus.size > planRules.max_products) {
      return NextResponse.json(
        {
          error: `Limite do plano ${planRules.name} excedido: ${uniqueSkus.size} produtos na simulação (máximo: ${planRules.max_products} produtos por simulação).`,
        },
        { status: 403 }
      )
    }

    if (!planRules.isUnlimitedSimulations && (monthSimulations || 0) >= planRules.max_simulations) {
      return NextResponse.json(
        {
          error: `Você atingiu o limite mensal de ${planRules.max_simulations} simulações do plano ${planRules.name}. Faça o upgrade para o plano Pro ou Avançado para liberar mais simulações.`,
        },
        { status: 403 }
      )
    }

    let targetSimId = simId
    let targetSimTitle =
      String(simTitle || '').trim() ||
      `Simulação ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`

    if (!targetSimId) {
      const { data: newSim, error: simErr } = await admin
        .from('inventory_simulations')
        .insert([{ store_id: storeId, title: targetSimTitle, period_days: 15, lead_time_days: 5 }])
        .select()
        .single()

      if (simErr || !newSim) {
        return NextResponse.json({ error: simErr?.message || 'Erro ao criar simulação' }, { status: 500 })
      }
      targetSimId = newSim.id
      targetSimTitle = newSim.title
    } else {
      const { data: existingSim } = await admin
        .from('inventory_simulations')
        .select('id, title')
        .eq('id', targetSimId)
        .eq('store_id', storeId)
        .maybeSingle()
      if (!existingSim) {
        return NextResponse.json({ error: 'Simulação não encontrada ou não pertence à sua loja.' }, { status: 403 })
      }
      if (existingSim.title) targetSimTitle = existingSim.title
    }

    // Limpa resíduos anteriores da loja usando service_role
    await admin.from('sales_history').delete().eq('store_id', storeId)
    await admin.from('products').delete().eq('store_id', storeId)

    // Monta os produtos consolidados em memória para cálculo imediato e gravação no snapshot
    const productsMap = new Map<string, any>()

    for (const row of stockData) {
      const sku = String(row.SKU || row.sku || row.Codigo || 'SKU-GENERICO').trim()
      productsMap.set(sku, {
        id: `${targetSimId}-${sku}`,
        store_id: storeId,
        simulation_id: targetSimId,
        sku,
        name: String(row.Produto || row.nome || row.Descricao || 'Produto Sem Nome').trim(),
        category: String(row.Categoria || row.categoria || 'Geral').trim(),
        current_stock: Number(row.Estoque || row.quantidade || row.current_stock || 0),
        selling_price: Number(row.Preco || row.preco || 0),
        batch_number: String(row.Lote || row.batch_number || '').trim(),
        expiration_date: row.Validade || row.expiration_date || null,
        sales_history: [],
        inventory_simulations: { title: targetSimTitle },
      })
    }

    for (const row of salesData) {
      const sku = String(row.SKU || row.sku || row.Codigo || 'SKU-GENERICO').trim()
      const quantity_sold = Number(row.Quantidade_Vendida || row.Vendas || row.quantidade_vendida || 0)
      const sale_date = String(row.Data_Venda || row.data || new Date().toISOString().split('T')[0])

      if (!productsMap.has(sku)) {
        productsMap.set(sku, {
          id: `${targetSimId}-${sku}`,
          store_id: storeId,
          simulation_id: targetSimId,
          sku,
          name: String(row.Produto || row.nome || 'Produto').trim(),
          category: String(row.Categoria || row.categoria || 'Geral').trim(),
          current_stock: 0,
          selling_price: 0,
          batch_number: '',
          expiration_date: null,
          sales_history: [],
          inventory_simulations: { title: targetSimTitle },
        })
      }

      productsMap.get(sku).sales_history.push({ quantity_sold, sale_date })
    }

    const rawSnapshotProducts = Array.from(productsMap.values())
    const predictionSummary = buildInventoryPrediction(rawSnapshotProducts, 5)

    // Salva o snapshot completo no histórico de simulações (tabela products permanece 100% limpa!)
    const { error: updErr } = await admin
      .from('inventory_simulations')
      .update({
        snapshot: {
          rawProducts: rawSnapshotProducts,
          summary: predictionSummary,
          generatedAt: new Date().toISOString(),
        },
      })
      .eq('id', targetSimId)
      .eq('store_id', storeId)

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    await admin.from('usage_logs').insert([
      {
        store_id: storeId,
        user_id: user.id,
        action_type: simId ? 'reimport_spreadsheets' : 'create_simulation',
        details: `Simulação "${targetSimTitle}" processada (${rawSnapshotProducts.length} produtos únicos) e arquivada no histórico.`,
      },
    ])

    return NextResponse.json({
      success: true,
      simId: targetSimId,
      simTitle: targetSimTitle,
      productsCount: rawSnapshotProducts.length,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
