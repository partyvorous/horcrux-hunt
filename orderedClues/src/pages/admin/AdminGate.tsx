import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { AdminLogin } from './AdminLogin'
import { AdminProvider } from './AdminContext'

/** Shows the control-room login until someone signs in, then provides the admin context. */
export function AdminGate({ children }: { children: (email: string) => ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center text-gold-300">
        <Spinner size={30} />
      </div>
    )
  }
  if (!session) return <AdminLogin />
  return <AdminProvider>{children(session.user.email ?? 'admin')}</AdminProvider>
}
