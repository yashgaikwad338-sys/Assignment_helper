import { LogoutButton } from './logout-button'

interface AdminHeaderProps {
  profile: {
    full_name: string
    role: string
  }
}

export function AdminHeader({ profile }: AdminHeaderProps) {
  return (
    <header className="bg-white border-b border-gray-200 px-4 md:px-6 py-3 flex items-center justify-between">
      <div className="ml-12 md:ml-0">
        <h1 className="text-sm font-semibold text-gray-900">
          Welcome back, {profile.full_name}
        </h1>
        <p className="text-xs text-gray-500">
          {new Date().toLocaleDateString('en-IN', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </p>
      </div>
      <LogoutButton />
    </header>
  )
}
