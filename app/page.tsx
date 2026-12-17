import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { CommandDashboard } from '@/components/command/command-dashboard'
import { SESSION_COOKIE_NAME, parseSessionValue } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

export default async function Page() {
  const cookieStore = await cookies()
  const rawSession = cookieStore.get(SESSION_COOKIE_NAME)?.value
  const session = parseSessionValue(rawSession)

  if (!session) {
    redirect('/login')
  }

  return <CommandDashboard initialSession={session} />
}
