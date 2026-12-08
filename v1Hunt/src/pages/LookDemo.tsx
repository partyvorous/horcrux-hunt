import { PlayerLogin } from './player/Login'
import { AdminProvider } from './admin/AdminContext'
import { HuntPage } from './admin/HuntPage'
import { ClueCard } from './player/ClueCard'
import { PowersPanel } from './player/PowersPanel'
import { DEFAULT_SETTINGS } from '../lib/types'
import type { PlayerLocation, PlayerPower, PlayerState } from '../lib/types'

/**
 * Dev-only gallery for checking the look without a backend: /look-demo?view=login or ?view=clues.
 * The sign-in screen's one network call is answered locally.
 */
const realFetch = window.fetch.bind(window)
window.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url.includes('/rpc/public_teams')) {
    return Promise.resolve(
      new Response(
        JSON.stringify({
          event_name: 'The Horcrux Hunt · Day 1',
          teams: [
            { id: '1', name: 'Gryffin Doors', founder_name: 'Aarav Mehta' },
            { id: '2', name: 'Night Owls', founder_name: 'Isha Rao' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
  }
  // admin pages: one event with one empty cluster
  const json = (body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  if (url.includes('/rest/v1/events')) {
    return json([
      { id: 'e1', name: 'The Horcrux Hunt - Saturday', is_active: false, settings: {}, created_at: new Date().toISOString() },
    ])
  }
  if (url.includes('/rest/v1/clusters')) return json([{ id: 'c1', event_id: 'e1', name: 'Cluster A', position: 1, is_active: false }])
  if (url.includes('/rest/v1/locations') || url.includes('/rest/v1/location_secrets') || url.includes('/rest/v1/hints')) return json([])
  return realFetch(input, init)
}

const POWERS: PlayerPower[] = [
  { id: 'p1', key: 'early_unlock', name: 'Early Unlock', description: '', uses_left: 1, uses_total: 1 },
]

const OPEN: PlayerLocation = {
  id: 'a',
  label: 'Clue 2',
  access: 'open',
  status: null,
  clue: 'Where the old stone remembers every footstep,\nand the kings of the garden keep their silence,\nlook for the seat that was never meant to be sat upon.',
  overloaded: false,
  allow_power_unlock: true,
  allow_skip_unlock: true,
  points_awarded: null,
  skip_count: 0,
  hints: [
    { id: 'h1', number: 1, kind: 'text', cost: 10, revealed: true, used_power: false, url: null, body: 'Think of a place where kings sit but never rule.' },
    { id: 'h2', number: 2, kind: 'location', cost: 20, revealed: false, used_power: false, url: null, body: null },
    { id: 'h3', number: 3, kind: 'image', cost: 30, revealed: false, used_power: false, url: null, body: null },
  ],
}

const LOCKED: PlayerLocation = {
  ...OPEN,
  id: 'b',
  label: 'Clue 3',
  access: 'locked',
  clue: null,
  skip_count: 2,
  hints: [],
}

const DEMO_POWERS: PlayerPower[] = [
  { id: 'p1', key: 'early_unlock', name: 'Early Unlock', description: 'Break the seal on one locked clue ahead of schedule.', uses_left: 1, uses_total: 1 },
  { id: 'p2', key: 'free_hint', name: 'Free Hints', description: 'Reveal Hint 1 or Hint 2 without losing points. Shared by the whole team.', uses_left: 3, uses_total: 3 },
  { id: 'p3', key: 'snatch', name: 'Snatch Points', description: 'Seize points from rival teams, up to the per-team limit.', uses_left: 1, uses_total: 1 },
  { id: 'p4', key: 'freeze', name: 'Freeze a Team', description: 'Freeze a rival team for 10 minutes. Track them on the Marauder\'s Map while it lasts.', uses_left: 1, uses_total: 1 },
  { id: 'p5', key: 'skip_queue', name: 'Skip the Queue', description: 'Jump to the front of a challenge queue. One use.', uses_left: 1, uses_total: 1 },
  { id: 'p6', key: 'head_start', name: 'Early Head Start', description: 'Start 10 minutes ahead of the other teams.', uses_left: 1, uses_total: 1 },
]

const DEMO_STATE = {
  powers: DEMO_POWERS,
  locations: [OPEN, LOCKED],
  active: { status: 'reached', queue_rank: 3, priority: false },
  standing: { used: 0, max: 2, available: true },
  freezes: [],
  snatch_pending: false,
  event: { settings: DEFAULT_SETTINGS },
} as unknown as PlayerState

export default function LookDemo() {
  const view = new URLSearchParams(window.location.search).get('view') ?? 'login'
  document.documentElement.classList.toggle('still', window.location.search.includes('still'))
  if (view === 'login') return <PlayerLogin onLoggedIn={() => undefined} />
  if (view === 'powers') {
    return (
      <PowersPanel
        data={DEMO_STATE}
        busy={null}
        error={null}
        info={null}
        onClose={() => undefined}
        onUnseal={() => undefined}
        onSkipQueue={() => undefined}
        onFreeze={() => undefined}
        onSnatch={() => undefined}
        onStanding={() => undefined}
        onTrackOnMap={() => undefined}
        onFreezeDone={() => undefined}
      />
    )
  }
  if (view === 'lean') {
    const rows: PlayerLocation[] = [
      { ...OPEN, id: 'r1', label: 'Clue 1', status: 'completed', access: 'done', points_awarded: 80 },
      { ...OPEN, id: 'r2', label: 'Clue 2', status: 'skipped', access: 'done' },
      { ...OPEN, id: 'r3', label: 'Clue 3', access: 'active', status: 'reached' },
      { ...OPEN, id: 'r4', label: 'Clue 4' },
      { ...LOCKED, id: 'r5', label: 'Clue 5' },
    ]
    return (
      <div className="mx-auto max-w-xl space-y-2.5 px-4 py-8">
        {rows.map((loc) => (
          <ClueCard
            key={loc.id}
            open={false}
            onToggle={() => undefined}
            loc={loc}
            powers={DEMO_POWERS}
            settings={DEFAULT_SETTINGS}
            startDisabled={false}
            busy={null}
            onGo={() => undefined}
            onHint={() => undefined}
            onEarlyUnlock={() => undefined}
            onSkipUnlock={() => undefined}
          />
        ))}
      </div>
    )
  }
  if (view === 'hunt') {
    return (
      <AdminProvider>
        <div className="mx-auto max-w-7xl px-4 py-6">
          <HuntPage />
        </div>
      </AdminProvider>
    )
  }
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-8">
      {[OPEN, LOCKED].map((loc) => (
        <ClueCard
          key={loc.id}
          open={loc.id === 'a' || window.location.search.includes('all')}
          onToggle={() => undefined}
          loc={loc}
          powers={POWERS}
          settings={DEFAULT_SETTINGS}
          startDisabled={false}
          busy={null}
          onGo={() => undefined}
          onHint={() => undefined}
          onEarlyUnlock={() => undefined}
          onSkipUnlock={() => undefined}
        />
      ))}
    </div>
  )
}
