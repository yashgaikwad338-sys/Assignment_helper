import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { isDemoMode, DEMO_ADMIN_PROFILE, DEMO_WRITER_PROFILE, DEMO_WRITER_RECORD } from '@/lib/demo'

export async function getUser() {
  if (isDemoMode()) {
    return {
      id: DEMO_ADMIN_PROFILE.id,
      email: DEMO_ADMIN_PROFILE.email,
    }
  }
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return null
  return user
}

export async function getUserProfile() {
  if (isDemoMode()) {
    return DEMO_ADMIN_PROFILE
  }
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return null
  
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()
  
  return profile
}

export async function requireAdmin() {
  if (isDemoMode()) {
    return DEMO_ADMIN_PROFILE
  }
  const profile = await getUserProfile()
  if (!profile || profile.role !== 'admin') {
    redirect('/login')
  }
  return profile
}

export async function requireWriter() {
  if (isDemoMode()) {
    return {
      profile: DEMO_WRITER_PROFILE,
      writer: DEMO_WRITER_RECORD,
    }
  }
  const user = await getUser()
  if (!user) {
    redirect('/login')
  }
  const profile = await getUserProfile()
  if (!profile || (profile.role !== 'writer' && profile.role !== 'admin')) {
    redirect('/login')
  }
  const supabase = await createClient()
  const { data: writer } = await supabase
    .from('writers')
    .select('*')
    .eq('profile_id', user.id)
    .maybeSingle()

  return {
    profile,
    writer,
  }
}

export async function requireAuth() {
  if (isDemoMode()) {
    return { id: DEMO_ADMIN_PROFILE.id, email: DEMO_ADMIN_PROFILE.email }
  }
  const user = await getUser()
  if (!user) {
    redirect('/login')
  }
  return user
}
