import { useState } from 'react'
import { playerSession } from '../../lib/session'
import { PlayerDashboard } from './Dashboard'
import { PlayerLogin } from './Login'

export default function PlayerApp() {
  const [token, setToken] = useState<string | null>(playerSession.get())

  if (!token) {
    return (
      <PlayerLogin
        onLoggedIn={(t) => {
          playerSession.set(t)
          setToken(t)
        }}
      />
    )
  }
  return (
    <PlayerDashboard
      token={token}
      onLogout={() => {
        playerSession.clear()
        setToken(null)
      }}
    />
  )
}
