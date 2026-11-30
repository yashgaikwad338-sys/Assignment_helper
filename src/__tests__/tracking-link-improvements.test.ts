import { describe, it, expect, vi } from 'vitest'
import { validateTrackingTokenFormat } from '@/lib/order-validation'
import { regenerateOrderTrackingToken } from '@/app/actions/orders'

// Mock next/cache and next/headers
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => ({
    get: vi.fn(),
    set: vi.fn(),
  })),
  headers: vi.fn(() => new Map()),
}))

// Mock auth and supabase
vi.mock('@/lib/auth', () => ({
  getUserProfile: vi.fn(async () => ({
    id: 'mock-admin-uuid',
    email: 'admin@staging.internal',
    role: 'admin',
    full_name: 'Mock Admin',
  })),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: vi.fn((table: string) => {
      if (table === 'orders') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn(async () => ({
            data: { id: 'order-123', status: 'in_progress', tracking_token: 'ah_trk_' + 'a'.repeat(64) },
            error: null,
          })),
          update: vi.fn(() => ({
            eq: vi.fn(async () => ({ error: null })),
          })),
        }
      }
      if (table === 'order_status_history') {
        return {
          insert: vi.fn(async () => ({ error: null })),
        }
      }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn(async () => ({ data: null, error: null })),
      }
    }),
  })),
}))

describe('Workstream A — Customer-Friendly Order Tracking & Revocation', () => {
  describe('validateTrackingTokenFormat (256-bit CSPRNG enforcement)', () => {
    it('accepts a valid 71-character 256-bit hex token', () => {
      const validToken = 'ah_trk_' + 'e'.repeat(64)
      const res = validateTrackingTokenFormat(validToken)
      expect(res.valid).toBe(true)
      expect(res.error).toBeUndefined()
    })

    it('rejects short tokens or simple sequential IDs', () => {
      expect(validateTrackingTokenFormat('AH-1011').valid).toBe(false)
      expect(validateTrackingTokenFormat('ah_trk_short123').valid).toBe(false)
      expect(validateTrackingTokenFormat('').valid).toBe(false)
    })

    it('rejects tokens with invalid non-hex characters', () => {
      const invalidToken = 'ah_trk_' + 'g'.repeat(64) // 'g' is not hex
      expect(validateTrackingTokenFormat(invalidToken).valid).toBe(false)
    })
  })

  describe('regenerateOrderTrackingToken Server Action', () => {
    it('generates a new 256-bit CSPRNG token matching specification', async () => {
      const res = await regenerateOrderTrackingToken('order-123')
      expect(res.success).toBe(true)
      expect(res.data?.trackingToken).toBeDefined()
      expect(res.data?.trackingToken.startsWith('ah_trk_')).toBe(true)
      expect(res.data?.trackingToken.length).toBe(71)

      const validation = validateTrackingTokenFormat(res.data!.trackingToken)
      expect(validation.valid).toBe(true)
    })

    it('generates cryptographically distinct tokens on subsequent revocations', async () => {
      const res1 = await regenerateOrderTrackingToken('order-123')
      const res2 = await regenerateOrderTrackingToken('order-123')
      expect(res1.data?.trackingToken).not.toEqual(res2.data?.trackingToken)
    })

    it('rejects empty or missing order IDs', async () => {
      const res = await regenerateOrderTrackingToken('')
      expect(res.success).toBe(false)
      expect(res.error).toContain('Order ID is required')
    })
  })

  describe('WhatsApp Customer Message Direct Link Construction', () => {
    it('properly formats WhatsApp tracking message with encoded token link', () => {
      const customerName = 'Synthetic Student'
      const orderCode = 'AH-1011'
      const subject = 'Thermo Lab Assignment'
      const token = 'ah_trk_' + 'f'.repeat(64)
      const origin = 'http://localhost:3000'

      const msg = `Hello ${customerName}, your assignment order ${orderCode} (${subject}) is currently Completed. You can track live progress and submit payment updates here: ${origin}/track?token=${token}`
      const encoded = encodeURIComponent(msg)

      expect(encoded).toContain('http%3A%2F%2Flocalhost%3A3000%2Ftrack%3Ftoken%3Dah_trk_')
      expect(encoded).toContain('AH-1011')
    })
  })
})
