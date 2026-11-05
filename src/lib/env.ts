export function getEnvVar(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(
      `Missing environment variable: ${name}. ` +
      `Please copy .env.example to .env.local and fill in your Supabase credentials.`
    )
  }
  return value
}

export function validateEnv() {
  const required = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ]
  const missing = required.filter(name => !process.env[name])
  if (missing.length > 0) {
    console.warn(
      `⚠️ Missing environment variables: ${missing.join(', ')}. ` +
      `Copy .env.example to .env.local and configure your Supabase credentials.`
    )
    return false
  }
  return true
}
