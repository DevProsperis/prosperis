import { createClient } from '@supabase/supabase-js'

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://rzdeymoqypusmvqsnnpy.supabase.co'

const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_CVh1_IfPVN4vIiLcPwSRnw_XCiR_eyi'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
