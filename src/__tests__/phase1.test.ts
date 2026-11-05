/**
 * Phase 1 Automated Tests — Assignment Helper OS
 *
 * All tests in this file run locally (no live Supabase required).
 * Tests that require a configured Supabase project are explicitly noted.
 *
 * Run: npm test
 */

import { describe, it, expect, vi, afterEach } from 'vitest'
import path from 'path'
import fs from 'fs'

// Project root is two levels up from src/__tests__/
const PROJECT_ROOT = path.resolve(__dirname, '../..')

// ---------------------------------------------------------------------------
// 1. ENVIRONMENT VARIABLE VALIDATION
// ---------------------------------------------------------------------------
describe('Environment variable validation (src/lib/env.ts)', () => {
  const originalEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.resetModules()
  })

  it('validateEnv returns true when both Supabase vars are set', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-value'
    vi.resetModules()
    const { validateEnv } = await import('@/lib/env')
    expect(validateEnv()).toBe(true)
  })

  it('validateEnv returns false and warns when NEXT_PUBLIC_SUPABASE_URL is missing', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-value'
    vi.resetModules()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { validateEnv } = await import('@/lib/env')
    expect(validateEnv()).toBe(false)
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('NEXT_PUBLIC_SUPABASE_URL'))
    warnSpy.mockRestore()
  })

  it('validateEnv returns false and warns when NEXT_PUBLIC_SUPABASE_ANON_KEY is missing', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    vi.resetModules()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { validateEnv } = await import('@/lib/env')
    expect(validateEnv()).toBe(false)
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('NEXT_PUBLIC_SUPABASE_ANON_KEY'))
    warnSpy.mockRestore()
  })

  it('validateEnv returns false when both vars are missing', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    vi.resetModules()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { validateEnv } = await import('@/lib/env')
    expect(validateEnv()).toBe(false)
    warnSpy.mockRestore()
  })

  it('getEnvVar throws a descriptive error for a missing variable', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    vi.resetModules()
    const { getEnvVar } = await import('@/lib/env')
    expect(() => getEnvVar('NEXT_PUBLIC_SUPABASE_URL')).toThrow(
      /Missing environment variable: NEXT_PUBLIC_SUPABASE_URL/
    )
  })

  it('getEnvVar returns the value when the variable exists', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co'
    vi.resetModules()
    const { getEnvVar } = await import('@/lib/env')
    expect(getEnvVar('NEXT_PUBLIC_SUPABASE_URL')).toBe('https://test.supabase.co')
  })
})

// ---------------------------------------------------------------------------
// 2. SERVICE-ROLE KEY NEVER IN CLIENT BUNDLES
// ---------------------------------------------------------------------------
describe('Security — service-role key must never appear in client-side source', () => {
  const clientFiles = [
    'src/app/login/page.tsx',
    'src/components/admin/sidebar.tsx',
    'src/components/admin/header.tsx',
    'src/components/admin/logout-button.tsx',
    'src/lib/supabase/client.ts',
    'src/app/layout.tsx',
    'src/app/page.tsx',
  ]

  it.each(clientFiles)(
    'client file "%s" does not reference SUPABASE_SERVICE_ROLE_KEY',
    (filePath) => {
      const absPath = path.join(PROJECT_ROOT, filePath)
      if (!fs.existsSync(absPath)) return
      const content = fs.readFileSync(absPath, 'utf-8')
      expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY')
    }
  )

  it('client.ts does not import createServerClient (server-only API)', () => {
    const absPath = path.join(PROJECT_ROOT, 'src/lib/supabase/client.ts')
    const content = fs.readFileSync(absPath, 'utf-8')
    expect(content).not.toContain('createServerClient')
  })

  it('client.ts uses createBrowserClient (safe public key only)', () => {
    const absPath = path.join(PROJECT_ROOT, 'src/lib/supabase/client.ts')
    const content = fs.readFileSync(absPath, 'utf-8')
    expect(content).toContain('createBrowserClient')
    expect(content).toContain('NEXT_PUBLIC_SUPABASE_URL')
    expect(content).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  })

  it('.env.local is listed in .gitignore so secrets are never committed', () => {
    const gitignorePath = path.join(PROJECT_ROOT, '.gitignore')
    const content = fs.readFileSync(gitignorePath, 'utf-8')
    const coversEnvLocal =
      content.includes('.env.local') || content.includes('.env*') || content.includes('.env')
    expect(coversEnvLocal).toBe(true)
  })

  it('.env.local does not contain an actual service-role key value', () => {
    const envLocalPath = path.join(PROJECT_ROOT, '.env.local')
    if (!fs.existsSync(envLocalPath)) return
    const content = fs.readFileSync(envLocalPath, 'utf-8')
    const lines = content.split('\n')
    const serviceRoleLine = lines.find((l) => l.startsWith('SUPABASE_SERVICE_ROLE_KEY='))
    if (serviceRoleLine) {
      const value = serviceRoleLine.split('=').slice(1).join('=').trim()
      expect(value).toBe('')
    }
  })
})

// ---------------------------------------------------------------------------
// 3. ADMIN ROUTE PROTECTION — STATIC ANALYSIS
// ---------------------------------------------------------------------------
describe('Admin route protection (static analysis)', () => {
  it('src/middleware.ts configures matcher covering application routes and calls updateSession', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/middleware.ts'),
      'utf-8'
    )
    expect(content).toContain('matcher')
    expect(content).toContain('updateSession')
  })

  it('middleware.ts redirects unauthenticated users away from /admin', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/lib/supabase/middleware.ts'),
      'utf-8'
    )
    expect(content).toContain("startsWith('/admin')")
    expect(content).toContain('/login')
    expect(content).toContain('NextResponse.redirect')
  })

  it('admin layout calls requireAdmin() (server-side role check)', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/layout.tsx'),
      'utf-8'
    )
    expect(content).toContain('requireAdmin')
  })

  it('requireAdmin redirects to /login when role is not admin', async () => {
    vi.resetModules()
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'writer-uuid' } },
            error: null,
          }),
        },
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: { id: 'writer-uuid', role: 'writer', full_name: 'Writer One' },
            error: null,
          }),
        }),
      }),
    }))

    let redirectTarget: string | null = null
    vi.doMock('next/navigation', () => ({
      redirect: vi.fn((url: string) => {
        redirectTarget = url
        throw new Error('NEXT_REDIRECT')
      }),
    }))

    const { requireAdmin } = await import('@/lib/auth')
    await expect(requireAdmin()).rejects.toThrow('NEXT_REDIRECT')
    expect(redirectTarget).toBe('/login')
    vi.resetModules()
  })

  it('requireAdmin returns profile when role is admin', async () => {
    vi.resetModules()
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'admin-uuid' } },
            error: null,
          }),
        },
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: { id: 'admin-uuid', role: 'admin', full_name: 'Manager' },
            error: null,
          }),
        }),
      }),
    }))
    vi.doMock('next/navigation', () => ({
      redirect: vi.fn(),
    }))

    const { requireAdmin } = await import('@/lib/auth')
    const profile = await requireAdmin()
    expect(profile).toBeTruthy()
    expect(profile?.role).toBe('admin')
    vi.resetModules()
  })
})

// ---------------------------------------------------------------------------
// 4. WRITER ACCESS RESTRICTIONS — STATIC ANALYSIS
// ---------------------------------------------------------------------------
describe('Writer access restrictions (static analysis)', () => {
  it('RLS migration file exists', () => {
    const rlsPath = path.join(PROJECT_ROOT, 'supabase/migrations/002_rls_policies.sql')
    expect(fs.existsSync(rlsPath)).toBe(true)
  })

  it('RLS migration enables RLS on the orders table', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/002_rls_policies.sql'),
      'utf-8'
    )
    expect(content).toContain('ENABLE ROW LEVEL SECURITY')
    expect(content).toContain('orders')
  })

  it('RLS migration has writer policies that restrict to own data', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/002_rls_policies.sql'),
      'utf-8'
    )
    expect(content).toContain('writer')
    expect(content).toContain('auth.uid()')
  })

  it('RLS migration prevents writers from seeing customer_payments', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/002_rls_policies.sql'),
      'utf-8'
    )
    // customer_payments is admin-only — verify it's in the file and no writer SELECT on it
    expect(content).toContain('customer_payments')
    expect(content).toContain('admin')
    // Verify there is NO writer SELECT policy on customer_payments
    expect(content).not.toContain('writer_customer_payments_select')
  })

  it('writer portal has no access to customer price fields (get_user_role guard present)', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/002_rls_policies.sql'),
      'utf-8'
    )
    expect(content).toContain('get_user_role()')
  })

  it('profiles table has no public/anon access policy', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/002_rls_policies.sql'),
      'utf-8'
    )
    expect(content).not.toContain('TO public')
    expect(content).not.toContain('TO anon')
  })
})

// ---------------------------------------------------------------------------
// 5. DASHBOARD EMPTY-STATE BEHAVIOUR
// ---------------------------------------------------------------------------
describe('Dashboard empty-state behaviour', () => {
  it('dashboard page handles DB failure gracefully (try/catch present)', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/page.tsx'),
      'utf-8'
    )
    expect(content).toContain('try {')
    expect(content).toContain('catch')
    expect(content).toContain('dbConnected = false')
  })

  it('dashboard shows a warning banner when DB is not configured', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/page.tsx'),
      'utf-8'
    )
    expect(content).toContain('Database not configured')
    expect(content).toContain('!dbConnected')
  })

  it('dashboard defaults all counts to zero when DB unavailable', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/page.tsx'),
      'utf-8'
    )
    expect(content).toContain('activeOrders: 0')
    expect(content).toContain('newEnquiries: 0')
    expect(content).toContain('pendingPayments: 0')
    expect(content).toContain('pendingPayouts: 0')
  })

  it('dashboard shows empty state for Recent Orders section', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/page.tsx'),
      'utf-8'
    )
    expect(content).toContain('No orders yet')
    expect(content).toContain('Recent Orders')
  })

  it('dashboard shows empty state for Urgent Deadlines section', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/page.tsx'),
      'utf-8'
    )
    expect(content).toContain('No urgent deadlines')
    expect(content).toContain('Urgent Deadlines')
  })

  it('quick action buttons are disabled and labelled Coming Soon', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/page.tsx'),
      'utf-8'
    )
    expect(content).toContain('disabled: true')
    expect(content).toContain('Soon')
  })

  it('getDashboardData queries real Supabase tables (not hardcoded values)', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/page.tsx'),
      'utf-8'
    )
    expect(content).toContain("from('orders')")
    expect(content).toContain("from('enquiries')")
    expect(content).toContain("from('customer_payments')")
    expect(content).toContain("from('writer_payouts')")
  })
})

// ---------------------------------------------------------------------------
// 6. SCHEMA INTEGRITY
// ---------------------------------------------------------------------------
describe('Database migration integrity', () => {
  it('foundation migration file exists', () => {
    const p = path.join(PROJECT_ROOT, 'supabase/migrations/001_foundation.sql')
    expect(fs.existsSync(p)).toBe(true)
  })

  it('money columns use INTEGER (paise), never FLOAT or DOUBLE PRECISION', () => {
    const rawContent = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/001_foundation.sql'),
      'utf-8'
    )
    // Strip SQL comments so prose like '-- (never float)' does not trigger false positive
    const sqlCodeOnly = rawContent.replace(/--.*$/gm, '')
    expect(sqlCodeOnly).not.toMatch(/\bFLOAT\b/i)
    expect(sqlCodeOnly).not.toMatch(/\bDOUBLE\s+PRECISION\b/i)
    expect(sqlCodeOnly).toMatch(/\bINTEGER\b/i)
  })

  it('all tables use UUID primary keys with gen_random_uuid()', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/001_foundation.sql'),
      'utf-8'
    )
    expect(content).toContain('gen_random_uuid()')
    expect(content).toContain('UUID')
  })

  it('orders table has both customer_deadline and internal_deadline', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/001_foundation.sql'),
      'utf-8'
    )
    expect(content).toContain('customer_deadline')
    expect(content).toContain('internal_deadline')
  })

  it('orders table snapshots both customer_rate and writer_rate', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/001_foundation.sql'),
      'utf-8'
    )
    expect(content).toContain('customer_rate_per_page')
    expect(content).toContain('writer_rate_per_page')
  })

  it('customer_payments table does not cascade-delete with orders', () => {
    const content = fs.readFileSync(
      path.join(PROJECT_ROOT, 'supabase/migrations/001_foundation.sql'),
      'utf-8'
    )
    // Find the customer_payments table block
    const start = content.indexOf('customer_payments')
    const end = content.indexOf('writer_payouts', start)
    const paymentSection = content.substring(start, end)
    expect(paymentSection).not.toContain('ON DELETE CASCADE')
  })
})

// ---------------------------------------------------------------------------
// 7. FILE STRUCTURE COMPLETENESS
// ---------------------------------------------------------------------------
describe('Required Phase 1 file structure', () => {
  const requiredFiles = [
    'src/middleware.ts',
    'src/app/layout.tsx',
    'src/app/page.tsx',
    'src/app/globals.css',
    'src/app/login/page.tsx',
    'src/app/admin/layout.tsx',
    'src/app/admin/page.tsx',
    'src/components/admin/sidebar.tsx',
    'src/components/admin/header.tsx',
    'src/components/admin/logout-button.tsx',
    'src/lib/auth.ts',
    'src/lib/env.ts',
    'src/lib/supabase/client.ts',
    'src/lib/supabase/server.ts',
    'src/lib/supabase/middleware.ts',
    'supabase/migrations/001_foundation.sql',
    'supabase/migrations/002_rls_policies.sql',
    '.env.example',
    'README.md',
  ]

  it.each(requiredFiles)('required file exists: %s', (filePath) => {
    const absPath = path.join(PROJECT_ROOT, filePath)
    expect(fs.existsSync(absPath)).toBe(true)
  })
})
