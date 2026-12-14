import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'

export const MASTER_PASSWORD = (process.env.ADMIN_MASTER_PASSWORD || '').trim()

const MAX_ATTEMPTS = 5
const BLOCK_WINDOW_MS = 15 * 60 * 1000
const failedAttempts = new Map<string, { count: number; blockedUntil: number }>()

function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for') || ''
  return fwd.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown'
}

function safeCompare(a: string, b: string): boolean {
  if (!a || !b) return false
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function checkAdminPasswordWithRateLimit(req: Request, providedPassword: string): { ok: boolean; rateLimited?: boolean } {
  const ip = getClientIp(req)
  const now = Date.now()
  const record = failedAttempts.get(ip)

  if (record && record.blockedUntil > now) {
    return { ok: false, rateLimited: true }
  }

  if (!MASTER_PASSWORD || !safeCompare(providedPassword.trim(), MASTER_PASSWORD)) {
    const nextCount = (record && record.blockedUntil <= now ? 0 : record?.count || 0) + 1
    failedAttempts.set(ip, {
      count: nextCount,
      blockedUntil: nextCount >= MAX_ATTEMPTS ? now + BLOCK_WINDOW_MS : 0,
    })
    return { ok: false, rateLimited: nextCount >= MAX_ATTEMPTS }
  }

  failedAttempts.delete(ip)
  return { ok: true }
}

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
    (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  ).trim()

  const check = checkAdminPasswordWithRateLimit(req, provided)
  if (!check.ok) {
    return null
  }

  const admin = getSupabaseAdmin()
  return { admin }
}
