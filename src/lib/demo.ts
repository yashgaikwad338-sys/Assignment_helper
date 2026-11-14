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

export const DEMO_WRITER_PROFILE = {
  id: 'demo-writer-uuid-11111111',
  full_name: 'Amit Sharma (Senior Engineering Writer)',
  email: 'amit.writer@assignmenthelper.local',
  phone: '+91 98901 22334',
  role: 'writer' as const,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}

export const DEMO_WRITER_RECORD = {
  id: 'w1',
  profile_id: 'demo-writer-uuid-11111111',
  display_name: 'Amit (Engg/Math)',
  phone: '+91 98901 22334',
  default_rate_per_page: 2500, // ₹25 in paise
  is_available: true,
  max_concurrent_orders: 5,
  subjects: ['Engineering', 'Mathematics', 'Physics', 'Mechanics'],
  notes: 'Consistently neat handwriting, SPPU format specialist',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}

