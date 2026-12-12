import { useState } from 'react'
import { StagesEditor } from './admin/StagesEditor'
import type { DraftStage } from './admin/stagesDraft'
import { MapIcon, SwapIcon } from '../components/icons'
import { MenuDivider, MenuItem, SideMenu } from '../components/SideMenu'
import { PlayerLogin } from './player/Login'
import { PlayerDashboard } from './player/Dashboard'
import { VolunteerDashboard } from './volunteer/Dashboard'
import { AdminProvider } from './admin/AdminContext'
import { HuntPage } from './admin/HuntPage'
import { ClueCard } from './player/ClueCard'
import { ServingPanel } from './player/MissionParts'
import { PowersPanel } from './player/PowersPanel'
import { SkipChallengeWarning } from './player/SkipChallengeWarning'
import { PowersPage } from './admin/PowersPage'
import { AuctionPage } from './admin/AuctionPage'
import { ControlRoom } from './admin/ControlRoom'
import { ConfirmModal, Modal } from '../components/ui'
import { DEFAULT_SETTINGS } from '../lib/types'
import type { ActiveAttempt, PlayerLocation, PlayerPower, PlayerState, VolunteerState } from '../lib/types'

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
  // the player dashboard: a team on its way to Clue 2
  if (url.includes('/rpc/player_state')) {
    return Promise.resolve(
      new Response(JSON.stringify(DASH_STATE), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
  }
  if (url.includes('/rpc/')) {
    return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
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
  const view = new URLSearchParams(window.location.search).get('view')
  if (view === 'powers-admin' || view === 'auction-admin') {
    if (url.includes('/rest/v1/powers')) return json(ADMIN_POWERS)
    if (url.includes('/rest/v1/team_powers')) return json(ADMIN_HELD)
    if (url.includes('/rest/v1/team_standings')) return json(ADMIN_STANDINGS)
    if (url.includes('/rest/v1/teams')) return json(ADMIN_TEAMS)
    if (url.includes('/rest/v1/power_auctions')) return json([])
  }
  if (view === 'control-admin') {
    if (url.includes('/rest/v1/clusters')) return json([{ id: 'c1', event_id: 'e1', name: 'Cluster A', position: 1, is_active: true }])
    if (url.includes('/rest/v1/locations')) return json(ADMIN_LOCATIONS)
    if (url.includes('/rest/v1/team_standings')) return json(ADMIN_STANDINGS)
    if (url.includes('/rest/v1/team_location_state')) {
      return json(url.includes('status=eq.skipped') ? ADMIN_SKIPPED : [])
    }
    if (url.includes('/rest/v1/teams')) return json(ADMIN_TEAMS)
    if (url.includes('/rest/v1/volunteers')) return json([])
  }
  if (url.includes('/rest/v1/locations') || url.includes('/rest/v1/location_secrets') || url.includes('/rest/v1/hints')) return json([])
  return realFetch(input, init)
}

const NOW = Date.now()
const iso = (offsetS: number) => new Date(NOW + offsetS * 1000).toISOString()

const mkPower = (key: string, name: string, description: string, price: number, color: string | null = null, in_auction = true) => ({
  id: `pw-${key}`, event_id: 'e1', key, name, description, default_price: price, default_uses: 1, color, is_custom: color !== null, in_auction,
})
const ADMIN_POWERS = [
  mkPower('early_unlock', 'Early Unlock', 'Break the seal on one locked clue ahead of schedule.', 100),
  mkPower('free_hint', 'Free Hints', 'Reveal Hint 1 or Hint 2 without losing points.', 80),
  mkPower('head_start', 'Early Head Start', 'Start 10 minutes ahead of the other teams.', 100, null, false),
  mkPower('wait_times', 'Sight of the Hourglass', 'See how long the wait is at every location, at all times.', 100),
  mkPower('custom_a1b2c3d4', 'Cloak of Whispers', 'Hear one secret hint from the organisers.', 90, '#ff6fb5'),
  mkPower('custom_e5f6a7b8', 'Gringotts Vault Key', 'Open one private vault of bonus points.', 140, '#37e07f'),
]
const ADMIN_TEAMS = [
  { id: 't1', event_id: 'e1', name: 'Gryffin Doors', password: 'owl-1234', founder_name: 'Aarav', founder_phone: '', whatsapp_url: '', frozen: false, standing_used: 0 },
  { id: 't2', event_id: 'e1', name: 'Night Owls', password: 'stag-4321', founder_name: 'Isha', founder_phone: '', whatsapp_url: '', frozen: false, standing_used: 0 },
]
const ADMIN_STANDINGS = [
  { team_id: 't1', event_id: 'e1', name: 'Gryffin Doors', frozen: false, points: 420 },
  { team_id: 't2', event_id: 'e1', name: 'Night Owls', frozen: false, points: 365 },
]
const ADMIN_HELD = [
  { id: 'h1', event_id: 'e1', team_id: 't1', power_id: 'pw-custom_a1b2c3d4', price: 90, uses_total: 1, uses_left: 1 },
  { id: 'h2', event_id: 'e1', team_id: 't2', power_id: 'pw-wait_times', price: 100, uses_total: 1, uses_left: 1 },
]
const ADMIN_LOCATIONS = [
  { id: 'a', event_id: 'e1', cluster_id: 'c1', name: 'The Old Stone Bench', position: 1, clue: '', map_url: '', lat: null, lng: null, radius_m: 150, is_locked: false, allow_power_unlock: true, allow_skip_unlock: true, overloaded: false },
  { id: 'b', event_id: 'e1', cluster_id: 'c1', name: 'The Quiet Fountain (no volunteer)', position: 2, clue: '', map_url: '', lat: null, lng: null, radius_m: 150, is_locked: false, allow_power_unlock: true, allow_skip_unlock: true, overloaded: false },
]
const ADMIN_SKIPPED = [
  { id: 's1', team_id: 't1', location_id: 'b', status: 'skipped', skip_kind: 'challenge', skipped_at: iso(-420), updated_at: iso(-420), event_id: 'e1' },
  { id: 's2', team_id: 't2', location_id: 'a', status: 'skipped', skip_kind: 'clue', skipped_at: iso(-3600), updated_at: iso(-3600), event_id: 'e1' },
]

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
  { id: 'p7', key: 'wait_times', name: 'Sight of the Hourglass', description: 'See how long the wait is at every location, at all times. Nothing to press: it simply shows on each clue.', uses_left: 1, uses_total: 1 },
  { id: 'p8', key: 'custom_a1b2c3d4', name: 'Cloak of Whispers', description: 'Hear one secret hint from the organisers.', uses_left: 1, uses_total: 1, color: '#ff6fb5', is_custom: true },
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

const DASH_STATE = {
  ...DEMO_STATE,
  member: { id: 'm1', name: 'Harry', phone: '9999999999' },
  team: {
    id: 't1', name: 'Gryffin Doors', founder_name: 'Aarav Mehta', whatsapp_url: 'https://chat.whatsapp.com/x',
    frozen: false, freeze_until: null, points: 420, active: true, inactive_reason: '',
  },
  event: { id: 'e1', name: 'The Horcrux Hunt', is_active: true, settings: DEFAULT_SETTINGS },
  cluster: { id: 'c1', name: 'Cluster A', position: 1 },
  locations: [
    { ...OPEN, access: 'active', status: 'heading', wait: new URLSearchParams(window.location.search).has('wait') ? { minutes: 12, serving: 1, waiting: 1 } : null },
    LOCKED,
  ],
  active: {
    location_id: 'a', label: 'Clue 2', status: 'heading', ahead: 0, queue_rank: 0, eta_minutes: 0,
    expected_minutes: 10, overloaded: false, help_requested: false, priority: false, verify: true, mission: null,
  },
  reach: null,
  tracking: { enabled: true, checking: false },
  notifications: [],
}

const VOL_STATE = {
  volunteer: { id: 'v1', name: 'Hagrid' },
  location: {
    id: 'a', name: 'The Old Stone Bench', map_url: 'https://maps.google.com', overloaded: false,
    cluster_name: 'Cluster A', mission_title: 'Sing the school song',
    mission_details: 'Every member sings one verse.', expected_minutes: 10, max_points: 100, death_eater_tasks: [],
  },
  teams: [
    { state_id: 's1', team_id: 't1', name: 'Gryffin Doors', status: 'serving', queue_pos: 1, heading_at: null, reached_at: null, serving_at: null, help_requested: false, frozen: false, freeze_until: null, priority: false },
    { state_id: 's2', team_id: 't2', name: 'Night Owls', status: 'reached', queue_pos: 2, heading_at: null, reached_at: null, serving_at: null, help_requested: false, frozen: false, freeze_until: null, priority: false },
    { state_id: 's3', team_id: 't3', name: 'Marauders', status: 'reached', queue_pos: 3, heading_at: null, reached_at: null, serving_at: null, help_requested: false, frozen: false, freeze_until: null, priority: false },
    { state_id: 's4', team_id: 't4', name: 'Dragon Post', status: 'heading', queue_pos: null, heading_at: null, reached_at: null, serving_at: null, help_requested: false, frozen: false, freeze_until: null, priority: false },
  ],
  completed: [],
  notifications: [],
} as unknown as VolunteerState

// the volunteer's screen with a timed mission: one team reading, one on the mission, one out of time, one not started
const serving = (id: string, name: string, t: { s: number | null; r: number; m: number }) => ({
  state_id: id, team_id: id, name, status: 'serving', queue_pos: 1, heading_at: null, reached_at: null, serving_at: null,
  help_requested: false, frozen: false, freeze_until: null, priority: false,
  mission_started_at: t.s === null ? null : iso(t.s), reading_ends_at: t.s === null ? null : iso(t.r), mission_ends_at: t.s === null ? null : iso(t.m),
})
const VOL_TIMED_STATE = {
  ...VOL_STATE,
  server_now: iso(0),
  location: { ...VOL_STATE.location, timed: true, reading_seconds: 60, mission_seconds: 600 },
  teams: [
    serving('x1', 'Gryffin Doors', { s: -20, r: 40, m: 640 }),
    serving('x2', 'Night Owls', { s: -200, r: -140, m: 460 }),
    serving('x3', 'Marauders', { s: -700, r: -640, m: -40 }),
    serving('x4', 'Dragon Post', { s: null, r: 0, m: 0 }),
    ...(VOL_STATE.teams ?? []).slice(1, 3),
  ],
} as unknown as VolunteerState

// the volunteer's screen with a staged mission: a team on stage 2 of 4, and one on the last stage
const stagedTeam = (id: string, name: string, index: number) => ({
  state_id: id, team_id: id, name, status: 'serving', queue_pos: 1, heading_at: null, reached_at: null, serving_at: null,
  help_requested: false, frozen: false, freeze_until: null, priority: false,
  stage_index: index, stage_total: 4, stage_title: ['The first riddle', 'The locked door', 'The singing portrait', 'The final oath'][index],
  stage_description: '<p>Find the <strong>bronze plaque</strong> and read the third line aloud.</p><ul><li>Everyone must be present</li><li>No phones</li></ul>',
})
const VOL_STAGED_STATE = {
  ...VOL_STATE,
  location: {
    ...VOL_STATE.location, staged: true,
    stage_titles: ['The first riddle', 'The locked door', 'The singing portrait', 'The final oath'],
  },
  teams: [stagedTeam('g1', 'Gryffin Doors', 1), stagedTeam('g2', 'Night Owls', 3), ...(VOL_STATE.teams ?? []).slice(2, 3)],
} as unknown as VolunteerState

function StagesDemo() {
  const [stages, setStages] = useState<DraftStage[]>([
    { key: 'a', title: 'The first riddle', description: '<p>Where do the <em>old stones</em> remember every footstep?</p>' },
    { key: 'b', title: '', description: '' },
  ])
  return (
    <div className="mx-auto max-w-2xl p-4">
      <StagesEditor stages={stages} onChange={setStages} />
    </div>
  )
}

export default function LookDemo() {
  const view = new URLSearchParams(window.location.search).get('view') ?? 'login'
  document.documentElement.classList.toggle('still', window.location.search.includes('still'))
  if (view === 'login') return <PlayerLogin onLoggedIn={() => undefined} />
  if (view === 'menu') {
    return (
      <SideMenu open onClose={() => undefined} title="Hagrid" subtitle="Cluster A · The Old Stone Bench">
        <MenuItem icon={<MapIcon width={20} height={20} />} label="The Marauder's Map" hint="See where every team is walking" />
        <MenuItem icon={<SwapIcon width={20} height={20} />} label="Switch location" hint="Leave this location and pick another" />
        <MenuDivider />
        <MenuItem danger label="Sign out" />
      </SideMenu>
    )
  }
  if (view === 'dash') return <PlayerDashboard token="demo" onLogout={() => undefined} />
  if (view === 'powers-admin') {
    return (
      <AdminProvider>
        <div className="mx-auto max-w-7xl px-4 py-6">
          <PowersPage />
        </div>
      </AdminProvider>
    )
  }
  if (view === 'auction-admin') {
    return (
      <AdminProvider>
        <div className="mx-auto max-w-7xl px-4 py-6">
          <AuctionPage />
        </div>
      </AdminProvider>
    )
  }
  if (view === 'control-admin') {
    return (
      <AdminProvider>
        <div className="mx-auto max-w-7xl px-4 py-6">
          <ControlRoom />
        </div>
      </AdminProvider>
    )
  }
  if (view === 'skipwarn') {
    return (
      <ConfirmModal
        open
        danger
        title="Skip this challenge?"
        body={<SkipChallengeWarning />}
        confirmLabel="Yes, skip it for good"
        onClose={() => undefined}
        onConfirm={() => undefined}
      />
    )
  }
  if (view === 'stages') {
    return <StagesDemo />
  }
  if (view === 'mission') {
    // /look-demo?view=mission&phase=unstarted|reading|mission|urgent|over|untimed  (add &still)
    const phase = new URLSearchParams(window.location.search).get('phase') ?? 'reading'
    const timing = {
      unstarted: { started_at: null, reading_ends_at: null, mission_ends_at: null },
      reading: { started_at: iso(-20), reading_ends_at: iso(40), mission_ends_at: iso(640) },
      mission: { started_at: iso(-200), reading_ends_at: iso(-140), mission_ends_at: iso(460) },
      urgent: { started_at: iso(-640), reading_ends_at: iso(-580), mission_ends_at: iso(42) },
      over: { started_at: iso(-700), reading_ends_at: iso(-640), mission_ends_at: iso(-40) },
      untimed: { started_at: null, reading_ends_at: null, mission_ends_at: null },
    }[phase] ?? { started_at: null, reading_ends_at: null, mission_ends_at: null }
    const timed = phase !== 'untimed'
    // &stage=0..3 shows a staged mission on that stage (4 stages)
    const stageParam = new URLSearchParams(window.location.search).get('stage')
    const stageIndex = stageParam === null ? null : Math.min(Math.max(Number(stageParam) || 0, 0), 3)
    const demoStages = [
      { index: 0, title: 'The first riddle', description: '<p>Where do the <em>old stones</em> remember every footstep? Name the place.</p>' },
      { index: 1, title: 'The locked door', description: '<p>Find the door with <strong>three keyholes</strong> and photograph the whole team in front of it.</p>' },
      { index: 2, title: 'The singing portrait', description: '<p>Every member sings one verse, <strong>in tune</strong>.</p><ul><li>One holds the banner</li><li>One films it</li></ul>' },
      { index: 3, title: 'The final oath', description: '<p>Swear the oath together, loudly.</p>' },
    ]
    const active = {
      location_id: 'a', label: 'Clue 2', status: 'serving', ahead: 0, queue_rank: 0, eta_minutes: 0, expected_minutes: 10,
      overloaded: false, help_requested: false, priority: false, verify: false,
      mission: {
        title: 'Sing the school song',
        details: stageIndex !== null || (timed && !timing.started_at) ? null : '<p>Every member sings one verse, <strong>in tune</strong>, while one holds the banner.</p>',
        timed, reading_seconds: 60, mission_seconds: 600, ...timing, server_now: iso(0),
        ...(stageIndex !== null
          ? { staged: true, stage_index: stageIndex, stage_total: 4, stages: timed && !timing.started_at ? [] : demoStages.slice(0, stageIndex + 1) }
          : {}),
      },
    } as ActiveAttempt
    return (
      <Modal open blocking title="Served at Clue 2" onClose={() => undefined}>
        <ServingPanel active={active} revealedLocal={phase === 'untimed'} revealing={false} onReveal={() => undefined} onFinishReading={() => undefined} />
      </Modal>
    )
  }
  if (view === 'wait') {
    const rows: PlayerLocation[] = [
      { ...OPEN, id: 'w1', label: 'Clue 1', wait: { minutes: 0, serving: 0, waiting: 0 } },
      { ...OPEN, id: 'w2', label: 'Clue 2', wait: { minutes: 12, serving: 1, waiting: 1 } },
      { ...OPEN, id: 'w3', label: 'Clue 3', wait: { minutes: 34, serving: 2, waiting: 3 } },
      { ...LOCKED, id: 'w4', label: 'Clue 4', wait: { minutes: 6, serving: 1, waiting: 0 } },
      { ...OPEN, id: 'w5', label: 'Clue 5', status: 'skipped', access: 'done', clue: null, hints: [], skip_kind: 'challenge' },
      { ...OPEN, id: 'w6', label: 'Clue 6', status: 'completed', access: 'done', points_awarded: 70 },
    ]
    return (
      <div className="mx-auto max-w-xl space-y-2.5 px-4 py-8">
        {rows.map((loc) => (
          <ClueCard
            key={loc.id}
            open={window.location.search.includes('open=' + loc.id)}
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

  if (view === 'volunteer') {
    return (
      <VolunteerDashboard
        state={(window.location.search.includes('staged') ? VOL_STAGED_STATE : window.location.search.includes('timed') ? VOL_TIMED_STATE : VOL_STATE) as Parameters<typeof VolunteerDashboard>[0]['state']}
        token="demo"
        refresh={async () => undefined}
        onLogout={() => undefined}
      />
    )
  }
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
  if (view === 'rules') {
    // /look-demo?view=rules: the three ways a sealed clue can read, all opened, plus a negative score
    const rows: PlayerLocation[] = [
      { ...LOCKED, id: 'q1', label: 'Clue 3', skip_count: 2, open_rule: 'previous' },
      { ...LOCKED, id: 'q2', label: 'Clue 4', skip_count: 1, open_rule: 'clue', open_after_label: 'Clue 1' },
      { ...LOCKED, id: 'q3', label: 'Clue 6', skip_count: 0, open_rule: 'admin', allow_power_unlock: false, allow_skip_unlock: false },
      { ...OPEN, id: 'q4', label: 'Clue 2', status: 'completed', access: 'done', points_awarded: -20 },
    ]
    return (
      <div className="mx-auto max-w-xl space-y-2.5 px-4 py-8">
        {rows.map((loc) => (
          <ClueCard
            key={loc.id}
            open={loc.id !== 'q4'}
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
