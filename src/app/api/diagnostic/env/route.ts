import { NextResponse } from 'next/server'

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const isStaging = url.includes('qeualesnvhmrgjjnbozj')
  const isProduction = url.includes('dbydjzzfitfhzxwjjxeh')
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'

  let projectRef = 'unknown'
  try {
    const parsed = new URL(url)
    projectRef = parsed.hostname.split('.')[0]
  } catch {
    // ignore
  }

  return NextResponse.json({
    status: 'healthy',
    environment: isStaging ? 'staging' : isProduction ? 'production' : 'custom',
    runtimeProjectRef: projectRef,
    isStagingVerified: isStaging && !isProduction,
    demoModeActive: demoMode,
    timestamp: new Date().toISOString()
  })
}
