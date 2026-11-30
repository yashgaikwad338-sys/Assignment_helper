import 'server-only'
import { createClient } from '@supabase/supabase-js'

/**
 * Administrative server-only Supabase client.
 * Bypasses RLS using the SUPABASE_SERVICE_ROLE_KEY.
 * Restricted strictly to server-side mutations (e.g. server-mediated customer file uploads).
 * Must NEVER be imported into client components or leaked to the browser.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Missing Supabase administrative credentials (NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).'
    )
  }

  // Safety invariant: Ensure the client targets the configured staging project and NEVER production
  if (url.includes('dbydjzzfitfhzxwjjxeh')) {
    throw new Error('FATAL SECURITY VIOLATION: Production project referenced in admin client!')
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}
