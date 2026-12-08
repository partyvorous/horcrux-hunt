const PLAYER = 'hunt.player.token'
const VOLUNTEER = 'hunt.volunteer.token'

export const playerSession = {
  get: () => localStorage.getItem(PLAYER),
  set: (t: string) => localStorage.setItem(PLAYER, t),
  clear: () => localStorage.removeItem(PLAYER),
}

export const volunteerSession = {
  get: () => localStorage.getItem(VOLUNTEER),
  set: (t: string) => localStorage.setItem(VOLUNTEER, t),
  clear: () => localStorage.removeItem(VOLUNTEER),
}

export const isSessionExpired = (message: string | undefined) =>
  Boolean(message && message.startsWith('Session expired'))
