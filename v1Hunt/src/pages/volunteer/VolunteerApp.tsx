import { useEffect, useState } from 'react'
import { FullScreenMessage, Button, Spinner } from '../../components/ui'
import { isSessionExpired, volunteerSession } from '../../lib/session'
import { VolunteerDashboard, useVolunteerState } from './Dashboard'
import { LocationPicker } from './LocationPicker'
import { VolunteerLogin } from './Login'

export default function VolunteerApp() {
  const [token, setToken] = useState<string | null>(volunteerSession.get())

  if (!token) {
    return (
      <VolunteerLogin
        onLoggedIn={(t) => {
          volunteerSession.set(t)
          setToken(t)
        }}
      />
    )
  }
  return (
    <Home
      token={token}
      onLogout={() => {
        volunteerSession.clear()
        setToken(null)
      }}
    />
  )
}

function Home({ token, onLogout }: { token: string; onLogout: () => void }) {
  const { data, error, refresh } = useVolunteerState(token)

  useEffect(() => {
    if (isSessionExpired(error ?? undefined)) onLogout()
  }, [error, onLogout])

  if (!data) {
    if (error && !isSessionExpired(error)) {
      return (
        <FullScreenMessage title="The connection wavered">
          <p>{error}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={() => void refresh()}>Try again</Button>
            <Button variant="ghost" onClick={onLogout}>
              Sign out
            </Button>
          </div>
        </FullScreenMessage>
      )
    }
    return (
      <div className="flex min-h-screen items-center justify-center text-gold-300">
        <Spinner size={30} />
      </div>
    )
  }

  if (!data.location) {
    return (
      <LocationPicker token={token} name={data.volunteer.name} onDone={() => void refresh()} onLogout={onLogout} />
    )
  }

  return (
    <VolunteerDashboard
      state={data as Parameters<typeof VolunteerDashboard>[0]['state']}
      token={token}
      refresh={refresh}
      onLogout={onLogout}
    />
  )
}
