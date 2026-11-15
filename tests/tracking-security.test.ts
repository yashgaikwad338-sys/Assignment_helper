import { describe, it, expect } from 'vitest'
import { TRACKING_TOKEN_REGEX, validateTrackingTokenFormat } from '@/lib/order-validation'

describe('P0 Cryptographically Secure Tracking Token Validation', () => {
  const validHex64 = 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0'
  const validToken = `ah_trk_${validHex64}` // exactly 71 chars

  it('accepts exact 71-char token with ah_trk_ prefix and 64 lowercase hex chars', () => {
    expect(validToken.length).toBe(71)
    expect(TRACKING_TOKEN_REGEX.test(validToken)).toBe(true)
    const res = validateTrackingTokenFormat(validToken)
    expect(res.valid).toBe(true)
    expect(res.error).toBeUndefined()
  })

  it('rejects too-short tokens (< 71 chars)', () => {
    const shortToken = 'ah_trk_a1b2c3d4'
    const res = validateTrackingTokenFormat(shortToken)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Invalid token length')
  })

  it('rejects too-long tokens (> 71 chars)', () => {
    const longToken = `ah_trk_${validHex64}ab`
    const res = validateTrackingTokenFormat(longToken)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Invalid token length')
  })

  it('rejects invalid prefix', () => {
    const wrongPrefix = `trk_ah_${validHex64}`
    const res = validateTrackingTokenFormat(wrongPrefix)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Access Denied: Customer tracking strictly requires your 256-bit tracking token')
  })

  it('rejects uppercase hexadecimal characters', () => {
    const upperHex = validHex64.toUpperCase()
    const upperToken = `ah_trk_${upperHex}`
    const res = validateTrackingTokenFormat(upperToken)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Invalid token format')
  })

  it('rejects non-hex characters in token body', () => {
    const nonHexBody = validHex64.slice(0, 60) + 'xyz!'
    const nonHexToken = `ah_trk_${nonHexBody}`
    const res = validateTrackingTokenFormat(nonHexToken)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Invalid token format')
  })

  it('rejects sequential order codes (e.g. AH-1001)', () => {
    const res = validateTrackingTokenFormat('AH-1001')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Access Denied')
  })

  it('rejects 10-digit phone numbers (e.g. 9999900002)', () => {
    const res = validateTrackingTokenFormat('9999900002')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Access Denied')
  })

  it('rejects empty or whitespace input', () => {
    const res = validateTrackingTokenFormat('   ')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Access Denied')
  })
})
