/**
 * Local Development Demo Mode Helper
 *
 * Demo mode is strictly restricted to local development (NODE_ENV === 'development')
 * when NEXT_PUBLIC_DEMO_MODE === 'true'.
 * In production builds, this ALWAYS returns false.
 */

export function isDemoMode(): boolean {
  return (
    process.env.NODE_ENV === 'development' &&
    process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  )
}

export const DEMO_ADMIN_PROFILE = {
  id: 'demo-admin-uuid-00000000',
  full_name: 'Pooja (Operations Manager)',
  email: 'manager@assignmenthelper.local',
  phone: '+91 98220 99887',
  role: 'admin' as const,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}

