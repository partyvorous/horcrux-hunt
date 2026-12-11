import { useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { NotificationCenter } from '../../components/NotificationCenter'
import { MenuButton, MenuDivider, MenuItem, SideMenu } from '../../components/SideMenu'
import { Badge, Brand, Button, Select, SoundBanner, Spinner, ToastStack, cx } from '../../components/ui'
import { q } from '../../lib/adminData'
import { rpc, supabase } from '../../lib/supabase'
import type { AppNotification } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { useNotificationFeed } from '../../lib/useNotificationFeed'
import { useAdmin } from './AdminContext'
import { AdminGate } from './AdminGate'
import { AnnouncementsPage } from './AnnouncementsPage'
import { AuctionPage } from './AuctionPage'
import { ControlRoom } from './ControlRoom'
import { DeathEatersPage } from './DeathEatersPage'
import { EventPage } from './EventPage'
import { HuntPage } from './HuntPage'
import { MapPage } from './MapPage'
import { PointsPage } from './PointsPage'
import { PowersPage } from './PowersPage'
import { RosterPage } from './RosterPage'
import { TeamsPage } from './TeamsPage'
import { VolunteersPage } from './VolunteersPage'

export default function AdminApp() {
  return <AdminGate>{(email) => <Shell email={email} />}</AdminGate>
}

const NAV = [
  { to: '/admin', label: 'Control Room', end: true },
  { to: '/admin/event', label: 'Event' },
  { to: '/admin/teams', label: 'Teams' },
  { to: '/admin/roster', label: 'Roster' },
  { to: '/admin/hunt', label: 'Hunt' },
  { to: '/admin/volunteers', label: 'Volunteers' },
  { to: '/admin/powers', label: 'Powers' },
  { to: '/admin/auction', label: 'Auction' },
  { to: '/admin/death-eaters', label: 'Death Eaters' },
  { to: '/admin/announcements', label: 'Announce' },
  { to: '/admin/points', label: 'Points' },
  { to: '/admin/map', label: 'Map' },
]

function Shell({ email }: { email: string }) {
  const { events, event, liveEvent, setEventId, loading } = useAdmin()

  const { data: admin } = useLive(
    async () => {
      if (!event) return [] as (AppNotification & { team_id: string | null; location_id: string | null })[]
      const rows = await q<(AppNotification & { team_id: string | null; location_id: string | null })[]>(
        supabase
          .from('notifications')
          .select('*')
          .eq('event_id', event.id)
          .eq('audience', 'admin')
          .order('id', { ascending: false })
          .limit(30),
      )
      return rows
    },
    ['ops'],
    { enabled: Boolean(event) },
  )
  const { toasts, dismiss } = useNotificationFeed(admin, { storageKey: `hunt.notified.admin.${event?.id ?? 'none'}` })
  const { run } = useAction()
  const [menuOpen, setMenuOpen] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  return (
    <div className="min-h-screen">
      <SoundBanner />
      <ToastStack
        toasts={toasts}
        onDismiss={dismiss}
        renderActions={(t, close) => {
          if (t.kind !== 'help') return null
          const url = String(t.data.whatsapp_url ?? '')
          const teamId = String(t.data.team_id ?? '')
          return (
            <>
              {url && (
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md border border-emerald-500/40 px-3 py-1.5 text-xs text-emerald-400 hover:bg-emerald-500/10"
                >
                  Open WhatsApp group
                </a>
              )}
              <Button
                size="sm"
                onClick={() =>
                  void run('mark', () => rpc('admin_mark_reached', { p_team: teamId })).then((r) => {
                    if (r !== undefined) close()
                  })
                }
              >
                Mark reached
              </Button>
            </>
          )
        }}
      />

      <header className="sticky top-0 z-30 border-b border-gold-400/15 bg-ink-950/92 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <Brand align="left" small />
          <div className="flex items-center gap-2">
            {event && (
              <Select
                value={event.id}
                onChange={(e) => setEventId(e.target.value)}
                className="hidden !w-auto !py-1.5 text-xs md:block"
                aria-label="Event"
              >
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                    {e.is_active ? ' · LIVE' : ''}
                  </option>
                ))}
              </Select>
            )}
            <span className="hidden md:inline">
              {event && liveEvent?.id === event.id ? <Badge tone="green">Live</Badge> : <Badge tone="grey">Not live</Badge>}
            </span>
            <NotificationCenter items={admin} storageKey={`hunt.read.admin.${event?.id ?? 'none'}`} />
            <span className="hidden text-xs text-parch-500 lg:inline">{email}</span>
            <Button variant="ghost" size="sm" className="hidden md:inline-flex" onClick={() => void supabase.auth.signOut()}>
              Sign out
            </Button>
            <MenuButton className="md:hidden" onClick={() => setMenuOpen(true)} />
          </div>
        </div>
        <nav className="mx-auto hidden max-w-7xl gap-1 overflow-x-auto px-3 pb-2 md:flex">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cx(
                  'whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors',
                  isActive ? 'bg-gold-400/15 text-gold-300' : 'text-parch-300 hover:bg-white/5',
                )
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <SideMenu open={menuOpen} onClose={() => setMenuOpen(false)} title="Control Room" subtitle={email}>
        {event && (
          <div className="space-y-2 px-1 pb-2">
            <Select value={event.id} onChange={(e) => setEventId(e.target.value)} aria-label="Event">
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.is_active ? ' · LIVE' : ''}
                </option>
              ))}
            </Select>
            {liveEvent?.id === event.id ? <Badge tone="green">Live</Badge> : <Badge tone="grey">Not live</Badge>}
          </div>
        )}
        <MenuDivider />
        {NAV.map((n) => (
          <MenuItem
            key={n.to}
            label={n.label}
            active={n.end ? pathname === n.to : pathname.startsWith(n.to)}
            onClick={() => {
              setMenuOpen(false)
              navigate(n.to)
            }}
          />
        ))}
        <MenuDivider />
        <MenuItem
          danger
          label="Sign out"
          onClick={() => {
            setMenuOpen(false)
            void supabase.auth.signOut()
          }}
        />
      </SideMenu>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {loading ? (
          <div className="flex justify-center py-20 text-gold-300">
            <Spinner size={30} />
          </div>
        ) : (
          <Routes>
            <Route index element={<ControlRoom />} />
            <Route path="event" element={<EventPage />} />
            <Route path="teams" element={<TeamsPage />} />
            <Route path="hunt" element={<HuntPage />} />
            <Route path="volunteers" element={<VolunteersPage />} />
            <Route path="powers" element={<PowersPage />} />
            <Route path="auction" element={<AuctionPage />} />
            <Route path="death-eaters" element={<DeathEatersPage />} />
            <Route path="roster" element={<RosterPage />} />
            <Route path="announcements" element={<AnnouncementsPage />} />
            <Route path="points" element={<PointsPage />} />
            <Route path="map" element={<MapPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        )}
      </main>
    </div>
  )
}
