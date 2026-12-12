import type { MapArea } from './mapConfig'
export type Mood = 'info' | 'happy' | 'warning'

export interface AppNotification {
  id: number
  mood: Mood
  kind: string
  title: string
  body: string
  created_at: string
  data: Record<string, unknown>
}

export interface EventSettings {
  initial_points: number
  hint_costs: number[]
  skip_penalty: number
  standing_max_uses: number
  standing_cluster_position: number
  snatch_total: number
  snatch_max_per_team: number
  /** 1 = verify "reached" with GPS, 0 = accept a tap */
  location_check: number
  /** members who must be inside the radius for a team to count as reached */
  reach_min_members: number
  freeze_penalty: number
  freeze_radius_m: number
  freeze_cooldown_s: number
  /** length of the Freeze power, in seconds */
  freeze_duration_s: number
  /** the part of Bengaluru the Marauder's Map shows; unset means the whole city */
  map_area?: MapArea | null
  /** 1 = phones ping, report positions and are checked for togetherness; 0 = no tracking at all */
  tracking_enabled: number
  /** members within this distance of each other count as together */
  together_radius_m: number
  /** how often the system checks that a team is together (0 = only when the control room asks) */
  together_interval_s: number
  /** a member silent this long is flagged to their team */
  offline_after_s: number
}

export const DEFAULT_SETTINGS: EventSettings = {
  initial_points: 500,
  hint_costs: [10, 20, 30, 50],
  skip_penalty: 40,
  standing_max_uses: 2,
  standing_cluster_position: 1,
  snatch_total: 100,
  snatch_max_per_team: 50,
  location_check: 1,
  reach_min_members: 1,
  freeze_penalty: 20,
  freeze_radius_m: 40,
  freeze_cooldown_s: 120,
  freeze_duration_s: 600,
  tracking_enabled: 1,
  together_radius_m: 100,
  together_interval_s: 600,
  offline_after_s: 180,
}

// ---------------------------------------------------------------- player
export interface PublicTeams {
  event_name: string | null
  teams: { id: string; name: string; founder_name: string }[]
}

export interface PlayerHint {
  id: string
  number: number
  kind: 'text' | 'image' | 'location'
  cost: number
  revealed: boolean
  used_power: boolean
  url: string | null
  /** the hint itself, for text hints */
  body: string | null
}

/** How a sealed clue opens: when every earlier clue is finished, when one chosen clue is, or when the control room says so. */
export type OpenRule = 'previous' | 'clue' | 'admin'

export interface PlayerLocation {
  id: string
  label: string
  access: 'done' | 'active' | 'open' | 'locked'
  status: 'unlocked' | 'heading' | 'reached' | 'serving' | 'completed' | 'skipped' | null
  clue: string | null
  overloaded: boolean
  allow_power_unlock: boolean
  allow_skip_unlock: boolean
  points_awarded: number | null
  skip_count: number
  /** how this clue opens while sealed: after every earlier clue, after one chosen clue, or by the control room */
  open_rule?: OpenRule
  /** for open_rule 'clue': the label of the clue it waits for, such as "Clue 1" */
  open_after_label?: string | null
  hints: PlayerHint[]
  /** why a skipped location is skipped: the team skipped the challenge itself (sealed for good), or skipped it to open a later clue */
  skip_kind?: 'challenge' | 'clue' | null
  /** the wait here for a team arriving now; sent only to a team holding the wait-time power */
  wait?: WaitInfo | null
}

export interface WaitInfo {
  /** estimated minutes before a team arriving now would be served; 0 means no wait */
  minutes: number
  /** teams being served right now */
  serving: number
  /** teams waiting in the queue */
  waiting: number
}

export interface ActiveAttempt {
  location_id: string
  label: string
  status: 'heading' | 'reached' | 'serving'
  ahead: number
  queue_rank: number
  eta_minutes: number
  expected_minutes: number
  overloaded: boolean
  help_requested: boolean
  /** this team used Skip the Queue and is served next */
  priority: boolean
  /** true when arrival is checked against GPS */
  verify: boolean
  mission: ActiveMission | null
}

/** The mission of the team being served, with its clock when the mission is timed. */
export interface ActiveMission {
  title: string
  /** a timed mission's details come only once the team has revealed it (null before that) */
  details: string | null
  timed: boolean
  reading_seconds: number
  mission_seconds: number
  started_at: string | null
  reading_ends_at: string | null
  mission_ends_at: string | null
  server_now: string
  /** a staged mission: the team sees its stages one at a time (details is null then) */
  staged?: boolean
  /** the stage the team is on, 0-based, and how many there are */
  stage_index?: number
  stage_total?: number
  /** the stages up to and including the current one. Later stages are never sent. */
  stages?: MissionStageView[]
}

export interface MissionStageView {
  index: number
  title: string
  description: string
}

export interface ReachInfo {
  check_id: string
  location_id: string
  expires_at: string
  status: 'pending' | 'passed' | 'failed'
}

export interface ReachResult {
  status: 'pending' | 'passed' | 'failed'
  verified: boolean
  check_id?: string
  distance_m?: number | null
  radius_m?: number
}

export interface PlayerPower {
  id: string
  /** a built-in key (see BuiltinPowerKey) or custom_xxxxxxxx for a power the control room made */
  key: string
  name: string
  description: string
  /** the stone colour of a custom power */
  color?: string | null
  is_custom?: boolean
  uses_left: number
  uses_total: number
}

export interface PlayerState {
  /** the server's clock when this was read */
  server_now?: string
  member: { id: string; name: string; phone: string }
  team: {
    id: string
    name: string
    founder_name: string
    whatsapp_url: string
    frozen: boolean
    /** set for a timed (power) freeze, null for an admin freeze that has no end */
    freeze_until: string | null
    points: number
    /** false while the control room has the team on hold; the reason is shown to the team */
    active: boolean
    inactive_reason: string
  }
  event: { id: string; name: string; is_active: boolean; settings: EventSettings }
  cluster: { id: string; name: string; position: number } | null
  locations: PlayerLocation[]
  active: ActiveAttempt | null
  powers: PlayerPower[]
  standing: { used: number; max: number; available: boolean }
  snatch_pending: boolean
  reach: ReachInfo | null
  /** freezes this team has cast that are still pending or running */
  freezes: { id: string; target: string; status: 'pending' | 'active'; ends_at: string | null }[]
  tracking: TrackingInfo
  notifications: AppNotification[]
}

/** What a team's screen knows about tracking and togetherness. */
export interface TrackingInfo {
  enabled: boolean
  /** changes each time a togetherness check starts: phones answer with a fresh fix */
  request_id?: string | null
  /** a check is under way: the avatar peeps out */
  checking?: boolean
  state?: 'unknown' | 'together' | 'apart'
  detail?: TogetherDetail | null
  checked_at?: string | null
  /** the latest "please log back in" reminder pushed by the control room */
  nudge?: { id: string; at: string } | null
  /** members who cannot be tracked right now, with the time left before the team is put on hold */
  problems?: { id: string; name: string; silent_s: number }[]
  excused?: { id: string; name: string; reason: string }[]
}

export interface TogetherDetail {
  /** each inner list is a set of people standing together */
  groups: string[][]
  /** members who did not answer the check */
  silent: string[]
  excused: string[]
  radius_m: number
}

/** The reasons offered when a teammate cannot be tracked. */
export const EXCUSES = [
  'Phone battery died',
  'Internet exhausted for the day',
  'Phone lost or broken',
  'Medical or emergency',
  'Other',
] as const

// ---------------------------------------------------------------- roster (control room)
export interface RosterMember {
  id: string
  name: string
  phone: string
  joined_at: string
  last_ping_at: string | null
  last_fix_at: string | null
  excuse: string | null
  status: 'online' | 'offline' | 'waiting' | 'excused' | 'untracked'
}
export interface RosterTeam {
  id: string
  name: string
  active: boolean
  inactive_reason: string
  together_state: 'unknown' | 'together' | 'apart'
  together_detail: TogetherDetail | null
  together_checked_at: string | null
  together_request_at: string | null
  checking: boolean
  members: RosterMember[]
}
export interface Roster {
  tracking: boolean
  server_time: string
  teams: RosterTeam[]
}
export interface AnnouncementRow {
  id: string
  event_id: string
  title: string
  body: string
  created_at: string
}

export interface RankRow {
  rank: number
  team_id: string
  name: string
  points: number
  is_me: boolean
}

/** What the standings reveal tells a team: its own place only. */
export interface StandingResult {
  rank: number
  total: number
  points: number
}

export interface SnatchSession {
  snatch_id: string
  leaderboard: RankRow[]
  targets: { team_id: string; name: string }[]
  total: number
  max_per_team: number
}

// ---------------------------------------------------------------- volunteer
export interface VolunteerLocationChoice {
  cluster: { id: string; name: string } | null
  locations: { id: string; name: string; taken: boolean }[]
}

export interface VolunteerTeamRow {
  state_id: string
  team_id: string
  name: string
  status: 'heading' | 'reached' | 'serving'
  queue_pos: number | null
  heading_at: string | null
  reached_at: string | null
  serving_at: string | null
  help_requested: boolean
  frozen: boolean
  freeze_until: string | null
  priority: boolean
  /** a timed mission: when the team revealed it and the two deadlines (null until revealed) */
  mission_started_at?: string | null
  reading_ends_at?: string | null
  mission_ends_at?: string | null
  /** a staged mission, for a team being served: its stage (0-based), how many there are, and the current one's text */
  stage_index?: number | null
  stage_total?: number | null
  stage_title?: string | null
  stage_description?: string | null
  /** the team's Death Eater, when one has been entered */
  death_eater?: string | null
}

export interface VolunteerState {
  /** the server's clock when this was read */
  server_now?: string
  volunteer: { id: string; name: string }
  location: {
    id: string
    name: string
    map_url: string
    overloaded: boolean
    cluster_name: string
    mission_title: string
    mission_details: string
    expected_minutes: number
    max_points: number
    /** a timed mission: teams have a reading time, then a mission time */
    timed?: boolean
    reading_seconds?: number
    mission_seconds?: number
    /** the mission has stages: the titles in order */
    staged?: boolean
    stage_titles?: string[] | null
    /** Death Eater tasks tied to this location: completing a team then asks about sabotage */
    death_eater_tasks?: { id: string; title: string; description: string }[]
  } | null
  teams?: VolunteerTeamRow[]
  completed?: { team_id: string; name: string; points: number | null; at: string }[]
  notifications?: AppNotification[]
}

// ---------------------------------------------------------------- admin rows
export interface EventRow {
  id: string
  name: string
  is_active: boolean
  settings: EventSettings
  created_at: string
}
export interface ClusterRow {
  id: string
  event_id: string
  name: string
  position: number
  is_active: boolean
}
export interface LocationRow {
  id: string
  event_id: string
  cluster_id: string
  name: string
  position: number
  clue: string
  map_url: string
  lat: number | null
  lng: number | null
  radius_m: number
  is_locked: boolean
  allow_power_unlock: boolean
  allow_skip_unlock: boolean
  overloaded: boolean
  /** only used while the clue is sealed (migration 0035) */
  open_rule: OpenRule
  /** for open_rule 'clue': the earlier clue of the same cluster that must be finished first */
  open_after: string | null
}
/** A clue the control room has opened for one team (open_rule 'admin'). */
export interface LocationGrantRow {
  team_id: string
  location_id: string
  event_id: string
  granted_at: string
  granted_by: string
}
export interface LocationSecretRow {
  location_id: string
  password: string
  mission_title: string
  mission_details: string
  expected_minutes: number
  max_points: number
  /** false = no time limit. When true the mission has a reading time and then a mission time. */
  timed: boolean
  reading_seconds: number
  mission_seconds: number
  /** the mission is a list of stages (see MissionStageRow) instead of one text */
  staged: boolean
}
export interface MissionStageRow {
  id: string
  location_id: string
  position: number
  title: string
  /** rich text (HTML), like the mission details */
  description: string
}
export interface HintRow {
  id: string
  location_id: string
  number: number
  kind: 'text' | 'image' | 'location'
  url: string
  body: string
}
export interface TeamRow {
  id: string
  event_id: string
  name: string
  password: string
  founder_name: string
  founder_phone: string
  whatsapp_url: string
  frozen: boolean
  standing_used: number
}
export interface DeathEaterRow {
  id: string
  event_id: string
  team_id: string
  name: string
}
export interface DeathEaterTaskRow {
  id: string
  event_id: string
  title: string
  description: string
  location_id: string | null
  created_at: string
}
export interface SabotageRow {
  id: string
  event_id: string
  team_id: string
  task_id: string
  location_id: string | null
  marked_by: string | null
  created_at: string
}
export interface VolunteerRow {
  id: string
  name: string
  phone: string
  location_id: string | null
}
/** The powers every event starts with. Custom powers have their own keys (custom_xxxxxxxx). */
export type BuiltinPowerKey =
  | 'early_unlock'
  | 'free_hint'
  | 'snatch'
  | 'freeze'
  | 'skip_queue'
  | 'death_eaters'
  | 'head_start'
  | 'wait_times'

export interface PowerRow {
  id: string
  event_id: string
  key: string
  name: string
  description: string
  default_price: number
  default_uses: number
  /** the stone colour (custom powers only) */
  color: string | null
  is_custom: boolean
  /** the Auction tab runs through the powers where this is on */
  in_auction: boolean
}
export interface TeamPowerRow {
  id: string
  team_id: string
  power_id: string
  price: number
  uses_total: number
  uses_left: number
}
export interface StandingRow {
  team_id: string
  event_id: string
  name: string
  frozen: boolean
  points: number
}
export interface LedgerRow {
  id: number
  team_id: string
  delta: number
  kind: string
  reason: string
  created_by: string
  created_at: string
}
export interface StateRow {
  id: string
  team_id: string
  location_id: string
  status: 'unlocked' | 'heading' | 'reached' | 'serving' | 'completed' | 'skipped'
  queue_pos: number | null
  help_requested: boolean
  priority: boolean
  heading_at: string | null
  reached_at: string | null
  serving_at: string | null
  completed_at: string | null
  points_awarded: number | null
  /** for a skipped location: skipped by the team itself ('challenge') or to open a later clue ('clue') */
  skip_kind: 'challenge' | 'clue' | null
  skipped_at: string | null
  updated_at: string
}

// ---------------------------------------------------------------- Marauder's Map
export interface MapTeam {
  key: string
  team_id: string
  name: string
  is_me: boolean
  /** a team this viewer froze: shown at its exact position */
  tracked?: boolean
  frozen?: boolean
  lat: number
  lng: number
  accuracy: number | null
  updated_at: string
}

export interface MapSnapshot {
  server_time: string
  teams: MapTeam[]
  /** the hunt area chosen in the control room; null or missing means the whole city */
  area?: MapArea | null
}

// ---------------------------------------------------------------- Freeze power
export interface FreezeTarget {
  team_id: string
  name: string
  state: 'free' | 'in_challenge' | 'pending' | 'frozen'
}

export interface FreezeTargets {
  duration_s: number
  teams: FreezeTarget[]
}

// ---------------------------------------------------------------- Powers auction
export interface PowerAuctionRow {
  event_id: string
  status: 'idle' | 'running' | 'finished'
  power_ids: string[]
  /** the power on the block; equals power_ids.length once the auction is finished */
  current_index: number
}

/** The usual running order of the built-in powers. */
export const POWER_ORDER: string[] = [
  'early_unlock',
  'free_hint',
  'snatch',
  'freeze',
  'skip_queue',
  'death_eaters',
  'head_start',
  'wait_times',
]

/** Built-in powers first in their usual order, then the control room's own by title. */
export function byPowerOrder(a: { key: string; name: string }, b: { key: string; name: string }) {
  const rank = (k: string) => {
    const i = POWER_ORDER.indexOf(k)
    return i === -1 ? POWER_ORDER.length : i
  }
  return rank(a.key) - rank(b.key) || a.name.localeCompare(b.name)
}
