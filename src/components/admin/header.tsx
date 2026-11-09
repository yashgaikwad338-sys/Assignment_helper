import { LogoutButton } from './logout-button'
import { isDemoMode } from '@/lib/demo'

interface AdminHeaderProps {
  profile: {
    full_name: string
    role: string
  }
}

export function AdminHeader({ profile }: AdminHeaderProps) {
  const isDemo = isDemoMode()

  return (
    <header className="bg-white border-b border-gray-200 px-4 md:px-6 py-3 flex items-center justify-between">
      <div className="ml-12 md:ml-0">
        <div className="flex items-center gap-2">
          <h1 className="text-sm font-semibold text-gray-900">
            Welcome back, {profile.full_name}
          </h1>
          {isDemo && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              DEMO DATA
            </span>
          )}
        </div>
        <p className="text-xs text-gray-500">
          {new Date().toLocaleDateString('en-IN', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {isDemo && (
          <span className="hidden sm:inline-flex text-[11px] text-gray-500 bg-gray-100 px-2.5 py-1 rounded border border-gray-200">
            Local Preview Mode
          </span>
        )}
        <LogoutButton />
      </div>
    </header>
  )
}
