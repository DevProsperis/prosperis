import { createClient } from '@supabase/supabase-js'

export const MASTER_PASSWORD = (process.env.ADMIN_MASTER_PASSWORD || '').trim()

export function getSupabaseAdmin() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()

  if (!url || !serviceKey || serviceKey.includes('COLE_') || serviceKey.includes('SUA_CHAVE')) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY não configurada corretamente no .env.local')
  }

  if (serviceKey.startsWith('sb_publishable_')) {
    throw new Error('Você colocou a chave Publishable em SUPABASE_SERVICE_ROLE_KEY. Use a chave Secret (sb_secret_... ou service_role).')
  }

  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function verifyAdminRequest(req: Request) {
  const provided = (
    req.headers.get('x-admin-password') ||
    (req.headers.get('authorization') || '').replace('Bearer ', '')
  ).trim()

  if (!MASTER_PASSWORD || !provided || provided !== MASTER_PASSWORD) {
    return null
  }

  const admin = getSupabaseAdmin()
  return { admin }
}
