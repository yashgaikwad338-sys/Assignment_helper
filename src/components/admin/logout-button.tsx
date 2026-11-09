'use client'

import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export function LogoutButton() {
  const router = useRouter()

  async function handleLogout() {
    try {
      const isDemo =
        process.env.NODE_ENV === 'development' &&
        process.env.NEXT_PUBLIC_DEMO_MODE === 'true'

      if (!isDemo && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        const supabase = createClient()
        await supabase.auth.signOut()
      }
    } catch {
      // Ignore in demo/unconfigured environment
    } finally {
      router.push('/login')
      router.refresh()
    }
  }

  return (
    <button
      onClick={handleLogout}
      className="text-sm text-gray-500 hover:text-gray-700 px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors"
    >
      Sign Out
    </button>
  )
}
