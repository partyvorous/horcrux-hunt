import { useEffect, useState } from 'react'
import { Badge, Button, Card, ConfirmModal, Field, FieldBlock, Input, Notice, SectionTitle, Select, Textarea, Toggle, cx } from '../../components/ui'
import { RichTextEditor } from '../../components/RichTextEditor'
import { ArrowDown, ArrowUp, ExternalIcon, ImageIcon, PinIcon, TextIcon, TrashIcon } from '../../components/icons'
import { q } from '../../lib/adminData'
import { getPosition, parseCoords } from '../../lib/geo'
import { rpc, supabase } from '../../lib/supabase'
import type { ClusterRow, EventSettings, HintRow, LocationRow, LocationSecretRow, MissionStageRow, OpenRule } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { normalizeRich } from '../../lib/richText'
import { useLive } from '../../lib/useLive'
import { ErrorLine, PageHeader, RequireEvent } from './shared'
import { StagesEditor } from './StagesEditor'
import { draftsFromRows, newDraftStage, stagesProblem } from './stagesDraft'
import type { DraftStage } from './stagesDraft'

/** An earlier clue of the same cluster, which a later clue may wait for. */
interface EarlierClue {
  id: string
  label: string
  name: string
}

type FullLocation = LocationRow & {
  location_secrets: LocationSecretRow | LocationSecretRow[] | null
  hints: HintRow[] | null
  mission_stages: MissionStageRow[] | null
}

const emptySecret = (id: string): LocationSecretRow => ({
  location_id: id,
  password: '',
  mission_title: '',
  mission_details: '',
  expected_minutes: 10,
  max_points: 100,
  timed: false,
  reading_seconds: 60,
  mission_seconds: 600,
  staged: false,
})

export function HuntPage() {
  return (
    <RequireEvent>
      {(event) => <HuntInner eventId={event.id} eventName={event.name} settings={event.settings} />}
    </RequireEvent>
  )
}

function HuntInner({ eventId, eventName, settings }: { eventId: string; eventName: string; settings: EventSettings }) {
  const { data, refresh, error: loadError } = useLive(
    async () => {
      // plain queries joined here, so one slow or rejected table cannot blank the whole page
      const [clusters, locs] = await Promise.all([
        q<ClusterRow[]>(supabase.from('clusters').select('*').eq('event_id', eventId).order('position')),
        q<LocationRow[]>(supabase.from('locations').select('*').eq('event_id', eventId).order('position')),
      ])
      const ids = locs.map((l) => l.id)
      const [secrets, hints, stages] =
        ids.length === 0
          ? [[], [], []]
          : await Promise.all([
              q<LocationSecretRow[]>(supabase.from('location_secrets').select('*').in('location_id', ids)),
              q<HintRow[]>(supabase.from('hints').select('*').in('location_id', ids)),
              q<MissionStageRow[]>(supabase.from('mission_stages').select('*').in('location_id', ids).order('position')),
            ])
      const locations: FullLocation[] = locs.map((l) => ({
        ...l,
        location_secrets: secrets.find((x) => x.location_id === l.id) ?? null,
        hints: hints.filter((h) => h.location_id === l.id),
        mission_stages: stages.filter((m) => m.location_id === l.id),
      }))
      return { clusters, locations }
    },
    ['global'],
  )
  const { busy, error, setError, run } = useAction()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [newCluster, setNewCluster] = useState('')
  const [deleteCluster, setDeleteCluster] = useState<ClusterRow | null>(null)

  const clusters = data?.clusters ?? []
  const selected = clusters.find((c) => c.id === selectedId) ?? clusters[0] ?? null
  const locations = (data?.locations ?? []).filter((l) => l.cluster_id === selected?.id)

  async function addCluster() {
    const name = newCluster.trim()
    if (!name) return
    const position = (clusters.at(-1)?.position ?? 0) + 1
    const rows = await run('addCluster', () =>
      q<ClusterRow[]>(supabase.from('clusters').insert({ event_id: eventId, name, position }).select('*')),
    )
    if (rows) {
      setNewCluster('')
      setSelectedId(rows[0].id)
      await refresh()
    }
  }

  async function swap<T extends { id: string; position: number }>(table: 'clusters' | 'locations', list: T[], index: number, dir: -1 | 1) {
    const a = list[index]
    const b = list[index + dir]
    if (!a || !b) return
    await run(`swap:${a.id}`, async () => {
      await q(supabase.from(table).update({ position: b.position }).eq('id', a.id))
      await q(supabase.from(table).update({ position: a.position }).eq('id', b.id))
    })
    await refresh()
  }

  async function addLocation() {
    if (!selected) return
    const position = (locations.at(-1)?.position ?? 0) + 1
    const rows = await run('addLoc', () =>
      q<LocationRow[]>(
        supabase
          .from('locations')
          .insert({ event_id: eventId, cluster_id: selected.id, name: `Location ${position}`, position })
          .select('*'),
      ),
    )
    if (rows) {
      await run('addSecret', () => q(supabase.from('location_secrets').insert({ location_id: rows[0].id })))
      await refresh()
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hunt"
        subtitle={`${eventName}. Clusters hold locations. Each location has a clue, hints, a mission and a volunteer password.`}
      />
      <ErrorLine message={error ?? loadError} />

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="space-y-3">
          <Card className="space-y-3 p-4">
            <SectionTitle>Clusters</SectionTitle>
            <ul className="space-y-1.5">
              {clusters.length === 0 && <li className="text-sm text-parch-500">No clusters yet.</li>}
              {clusters.map((c, i) => (
                <li key={c.id}>
                  <div
                    className={cx(
                      'flex items-center gap-1 rounded-md border px-2 py-1.5',
                      selected?.id === c.id ? 'border-gold-400/60 bg-gold-400/10' : 'border-ink-600 bg-ink-900/60',
                    )}
                  >
                    <button className="min-w-0 flex-1 truncate px-1 text-left text-sm text-parch-100" onClick={() => setSelectedId(c.id)}>
                      <span className="mr-2 text-parch-500">{i + 1}.</span>
                      {c.name}
                    </button>
                    {c.is_active && <Badge tone="green">Live</Badge>}
                    <button aria-label="Move up" disabled={i === 0} onClick={() => void swap('clusters', clusters, i, -1)} className="p-1 text-parch-300 disabled:opacity-30">
                      <ArrowUp width={14} height={14} />
                    </button>
                    <button aria-label="Move down" disabled={i === clusters.length - 1} onClick={() => void swap('clusters', clusters, i, 1)} className="p-1 text-parch-300 disabled:opacity-30">
                      <ArrowDown width={14} height={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Input value={newCluster} onChange={(e) => setNewCluster(e.target.value)} placeholder="New cluster name" onKeyDown={(e) => e.key === 'Enter' && void addCluster()} />
              <Button loading={busy === 'addCluster'} onClick={() => void addCluster()} disabled={!newCluster.trim()}>
                Add
              </Button>
            </div>
          </Card>
          <Notice tone="info">The live cluster is switched from the Control Room.</Notice>
        </aside>

        <section className="space-y-4">
          {!selected ? (
            <Card className="p-8 text-center text-sm text-parch-500">
              {clusters.length === 0
                ? 'Add a cluster in the left panel first. Then click it, and an "Add location" button appears here.'
                : 'Click a cluster on the left to see its locations.'}
            </Card>
          ) : (
            <>
              <ClusterHeader cluster={selected} onSaved={refresh} onDelete={() => setDeleteCluster(selected)} setError={setError} />
              {locations.length === 0 && <Card className="p-6 text-sm text-parch-500">No locations in this cluster yet.</Card>}
              {locations.map((loc, i) => (
                <LocationEditor
                  key={loc.id}
                  index={i}
                  total={locations.length}
                  earlier={locations.slice(0, i).map((l, j) => ({ id: l.id, label: `Clue ${j + 1}`, name: l.name }))}
                  loc={loc}
                  settings={settings}
                  onMove={(dir) => void swap('locations', locations, i, dir)}
                  onChanged={refresh}
                  setError={setError}
                />
              ))}
              <Button variant="secondary" loading={busy === 'addLoc'} onClick={() => void addLocation()}>
                Add location
              </Button>
            </>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteCluster)}
        danger
        title={`Delete ${deleteCluster?.name}?`}
        body="All its locations, hints and team progress on them will be removed."
        confirmLabel="Delete cluster"
        onClose={() => setDeleteCluster(null)}
        onConfirm={() => {
          const c = deleteCluster
          setDeleteCluster(null)
          if (c) void run('delCluster', () => q(supabase.from('clusters').delete().eq('id', c.id))).then(() => refresh())
        }}
      />
    </div>
  )
}

function ClusterHeader({
  cluster,
  onSaved,
  onDelete,
  setError,
}: {
  cluster: ClusterRow
  onSaved: () => Promise<void>
  onDelete: () => void
  setError: (m: string | null) => void
}) {
  const [name, setName] = useState(cluster.name)
  useEffect(() => setName(cluster.name), [cluster.id, cluster.name])

  async function rename() {
    try {
      await q(supabase.from('clusters').update({ name: name.trim() }).eq('id', cluster.id))
      await onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename')
    }
  }

  return (
    <Card className="flex flex-wrap items-end gap-3 p-4">
      <Field label="Cluster name" className="min-w-48 flex-1">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Button variant="secondary" disabled={!name.trim() || name === cluster.name} onClick={() => void rename()}>
        Rename
      </Button>
      <Button variant="danger" onClick={onDelete}>
        Delete cluster
      </Button>
    </Card>
  )
}

function LocationEditor({
  index,
  total,
  earlier,
  loc,
  settings,
  onMove,
  onChanged,
  setError,
}: {
  index: number
  total: number
  /** the clues before this one in its cluster */
  earlier: EarlierClue[]
  loc: FullLocation
  settings: EventSettings
  onMove: (dir: -1 | 1) => void
  onChanged: () => Promise<void>
  setError: (m: string | null) => void
}) {
  const secretFromRow = (): LocationSecretRow => {
    const s = Array.isArray(loc.location_secrets) ? loc.location_secrets[0] : loc.location_secrets
    return s ?? emptySecret(loc.id)
  }
  const [open, setOpen] = useState(false)
  const [d, setD] = useState<LocationRow>(loc)
  const [s, setS] = useState<LocationSecretRow>(secretFromRow())
  const [stages, setStages] = useState<DraftStage[]>(() => draftsFromRows(loc.mission_stages))
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [latText, setLatText] = useState(loc.lat == null ? '' : String(loc.lat))
  const [lngText, setLngText] = useState(loc.lng == null ? '' : String(loc.lng))
  const [paste, setPaste] = useState('')
  const [geoNote, setGeoNote] = useState<string | null>(null)

  const hints = [...(loc.hints ?? [])].sort((a, b) => a.number - b.number)
  // the opening rule exists from migration 0035; before it is run the editor leaves the columns alone
  const hasRules = 'open_rule' in loc
  const ruleOf = (r: LocationRow): OpenRule => (r.open_rule === 'clue' || r.open_rule === 'admin' ? r.open_rule : 'previous')
  const rule = ruleOf(d)
  const gateLabel = earlier.find((e) => e.id === loc.open_after)?.label
  const missingPassword = !secretFromRow().password
  const missingMission = !secretFromRow().mission_title

  function applyPaste(text: string) {
    const c = parseCoords(text)
    if (!c) {
      setGeoNote('No coordinates found. Paste "lat, lng" or a long Google Maps link. Short links hide them.')
      return
    }
    setLatText(String(c.lat))
    setLngText(String(c.lng))
    setGeoNote(`Coordinates set to ${c.lat}, ${c.lng}.`)
    setPaste('')
  }

  async function fillFromDevice() {
    setGeoNote('Reading your location…')
    try {
      const fix = await getPosition()
      setLatText(fix.lat.toFixed(6))
      setLngText(fix.lng.toFixed(6))
      setGeoNote(`Set from this device (accuracy about ${Math.round(fix.accuracy)} m). Stand at the spot for best results.`)
    } catch (e) {
      setGeoNote(e instanceof Error ? e.message : 'Could not read location')
    }
  }

  async function save() {
    setBusy(true)
    setError(null)
    try {
      // fall back to coordinates hidden in a long Maps link when none were entered
      const fromUrl = !latText.trim() && !lngText.trim() ? parseCoords(d.map_url) : null
      const lat = fromUrl ? fromUrl.lat : latText.trim() === '' ? null : Number(latText)
      const lng = fromUrl ? fromUrl.lng : lngText.trim() === '' ? null : Number(lngText)
      if ((lat === null) !== (lng === null) || (lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) || (lng !== null && (!Number.isFinite(lng) || Math.abs(lng) > 180))) {
        throw new Error('Enter both a valid latitude and longitude, or leave both empty.')
      }
      if (fromUrl) {
        setLatText(String(lat))
        setLngText(String(lng))
      }
      if (hasRules && d.is_locked && rule === 'clue' && !d.open_after) {
        throw new Error('Choose which clue must be finished before this one opens, or pick another rule.')
      }
      await q(
        supabase
          .from('locations')
          .update({
            ...(hasRules
              ? { open_rule: d.is_locked ? rule : 'previous', open_after: d.is_locked && rule === 'clue' ? d.open_after : null }
              : {}),
            lat,
            lng,
            radius_m: Math.max(10, Math.floor(Number(d.radius_m) || 150)),
            name: d.name.trim(),
            clue: normalizeRich(d.clue),
            map_url: d.map_url.trim(),
            is_locked: d.is_locked,
            allow_power_unlock: d.allow_power_unlock,
            allow_skip_unlock: d.allow_skip_unlock,
          })
          .eq('id', loc.id),
      )
      if (s.staged) {
        const problem = stagesProblem(stages)
        if (problem) throw new Error(problem)
      }
      const reading = Math.max(0, Math.floor(Number(s.reading_seconds) || 0))
      const mission = Math.max(0, Math.floor(Number(s.mission_seconds) || 0))
      if (s.timed && mission < 10) {
        throw new Error('A time-tracked mission needs a mission time of at least 10 seconds.')
      }
      if (reading > 7200 || mission > 14400) {
        throw new Error('Reading time can be up to 2 hours and mission time up to 4 hours.')
      }
      await q(
        supabase.from('location_secrets').upsert({
          location_id: loc.id,
          password: s.password.trim(),
          mission_title: s.mission_title,
          mission_details: normalizeRich(s.mission_details),
          expected_minutes: Math.max(1, Math.floor(Number(s.expected_minutes) || 10)),
          max_points: Math.max(0, Math.floor(Number(s.max_points) || 0)),
          timed: s.timed,
          reading_seconds: reading,
          mission_seconds: mission,
        }),
      )
      // the stages and the switch are written together, in one step on the server. The mission details
      // above stay stored even while the mission has stages, in case the switch is turned off again.
      await rpc('admin_save_stages', {
        p_location: loc.id,
        p_staged: s.staged,
        p_stages: stages.map((st) => ({ title: st.title.trim(), description: normalizeRich(st.description) })),
      })
      await onChanged()
      setSavedAt(Date.now())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    try {
      await q(supabase.from('locations').delete().eq('id', loc.id))
      await onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete')
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3">
        <button onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold-400/40 font-display text-sm text-gold-300">
            {index + 1}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-base text-parch-50">{loc.name}</span>
            <span className="flex flex-wrap gap-1.5 pt-0.5">
              {loc.is_locked && <Badge tone="grey">Sealed</Badge>}
              {loc.is_locked && loc.open_rule === 'admin' && <Badge tone="amber">Held by control room</Badge>}
              {loc.is_locked && loc.open_rule === 'clue' && gateLabel && <Badge tone="blue">Opens after {gateLabel}</Badge>}
              {hints.length > 0 && <Badge tone="blue">{hints.length} hints</Badge>}
              {secretFromRow().timed && <Badge tone="blue">Timed</Badge>}
              {secretFromRow().staged && (
                <Badge tone="blue">
                  {(loc.mission_stages ?? []).length} {(loc.mission_stages ?? []).length === 1 ? 'stage' : 'stages'}
                </Badge>
              )}
              {loc.lat == null && <Badge tone="grey">No GPS check</Badge>}
              {missingPassword && <Badge tone="amber">No password</Badge>}
              {missingMission && <Badge tone="amber">No mission</Badge>}
              {!loc.clue && <Badge tone="amber">No clue</Badge>}
            </span>
          </span>
        </button>
        <button aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)} className="p-1.5 text-parch-300 disabled:opacity-30">
          <ArrowUp width={16} height={16} />
        </button>
        <button aria-label="Move down" disabled={index === total - 1} onClick={() => onMove(1)} className="p-1.5 text-parch-300 disabled:opacity-30">
          <ArrowDown width={16} height={16} />
        </button>
      </div>

      {open && (
        <div className="space-y-6 border-t border-ink-700 px-5 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Location name" hint="Only volunteers and the control room see this, never players.">
              <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
            </Field>
            <Field label="Google Maps link" hint="Volunteers tap this to navigate.">
              <div className="flex gap-2">
                <Input value={d.map_url} onChange={(e) => setD({ ...d, map_url: e.target.value })} placeholder="https://maps.app.goo.gl/…" />
                {d.map_url && (
                  <a href={d.map_url} target="_blank" rel="noreferrer" aria-label="Open map" className="flex items-center rounded-md border border-ink-600 px-3 text-parch-300 hover:bg-white/5">
                    <ExternalIcon width={16} height={16} />
                  </a>
                )}
              </div>
            </Field>
            <FieldBlock label="Clue shown to players" className="sm:col-span-2" hint="Format the text and add pictures. Players see it exactly as written here.">
              <RichTextEditor value={d.clue} onChange={(html) => setD({ ...d, clue: html })} placeholder="Where the old stone remembers every footstep…" />
            </FieldBlock>
          </div>

          <div className="space-y-3 rounded-lg border border-ink-600 bg-ink-900/50 p-4">
            <div className="font-display text-sm uppercase tracking-[0.18em] text-gold-300">Arrival check</div>
            <p className="text-xs text-parch-500">
              Teams are marked reached only when their phones are inside this radius. Leave the coordinates empty to
              accept a tap without checking.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Latitude">
                <Input value={latText} onChange={(e) => setLatText(e.target.value)} inputMode="decimal" />
              </Field>
              <Field label="Longitude">
                <Input value={lngText} onChange={(e) => setLngText(e.target.value)} inputMode="decimal" />
              </Field>
              <Field label="Radius (metres)">
                <Input type="number" value={d.radius_m} onChange={(e) => setD({ ...d, radius_m: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Input
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                placeholder="Paste “19.0760, 72.8777” or a long Google Maps link"
                className="min-w-64 flex-1"
              />
              <Button variant="secondary" disabled={!paste.trim()} onClick={() => applyPaste(paste)}>
                Read coordinates
              </Button>
              <Button variant="ghost" onClick={() => void fillFromDevice()}>
                <PinIcon width={14} height={14} /> Use my location
              </Button>
            </div>
            {geoNote && <p className="text-xs text-parch-300">{geoNote}</p>}
          </div>

          <div className="space-y-3 rounded-lg border border-ink-600 bg-ink-900/50 p-4">
            <div className="font-display text-sm uppercase tracking-[0.18em] text-gold-300">Locking pattern</div>
            <Toggle checked={d.is_locked} onChange={(v) => setD({ ...d, is_locked: v })} label="Sealed at the start, and opens by the rule below" />
            {!d.is_locked && <p className="text-xs text-parch-500">Not sealed: every team can head here from the start.</p>}
            {d.is_locked && (
              <div className="space-y-3 border-l border-gold-400/30 pl-4">
                {hasRules ? (
                  <>
                    <Field
                      label="This clue opens when"
                      hint={
                        rule === 'previous'
                          ? 'Every earlier clue in this cluster is completed or skipped. This is the usual order, one after the other.'
                          : rule === 'clue'
                            ? 'The chosen clue is completed or skipped, for each team on its own. Several clues can wait for the same one: they all open together, and teams may take them in any order.'
                            : 'Never by itself. You open it for a team, or for every team, from the Control Room (Held clues). Powers and skipping cannot open it.'
                      }
                    >
                      <Select value={rule} onChange={(e) => setD({ ...d, open_rule: e.target.value as OpenRule })}>
                        <option value="previous">The previous clue is finished</option>
                        <option value="clue" disabled={earlier.length === 0}>
                          A chosen clue is finished
                        </option>
                        <option value="admin">The control room unlocks it</option>
                      </Select>
                    </Field>
                    {rule === 'clue' && (
                      <>
                        <Field label="Which clue must be finished first" hint="Only earlier clues of this cluster are offered.">
                          <Select value={d.open_after ?? ''} onChange={(e) => setD({ ...d, open_after: e.target.value || null })}>
                            <option value="">Choose a clue…</option>
                            {earlier.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.label} · {e.name}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        {d.open_after && !earlier.some((e) => e.id === d.open_after) && (
                          <Notice tone="warning">
                            The chosen clue is no longer before this one in the cluster, so until you choose again this clue opens when
                            every earlier clue is finished.
                          </Notice>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-parch-500">
                    This clue opens once every earlier clue is completed or skipped. Run migration 0035 to choose other rules.
                  </p>
                )}
                {rule !== 'admin' && (
                  <>
                    <Toggle
                      checked={d.allow_power_unlock}
                      onChange={(v) => setD({ ...d, allow_power_unlock: v })}
                      label="Teams holding Early Unlock may open it ahead of time"
                    />
                    <Toggle
                      checked={d.allow_skip_unlock}
                      onChange={(v) => setD({ ...d, allow_skip_unlock: v })}
                      label={
                        rule === 'clue'
                          ? `Teams may skip the chosen clue to open it (−${settings.skip_penalty} pts, a skipped clue is gone for good)`
                          : `Teams may skip unfinished earlier clues to open it (−${settings.skip_penalty} pts each, skipped clues are gone for good)`
                      }
                    />
                  </>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-lg border border-ink-600 bg-ink-900/50 p-4">
            <div className="font-display text-sm uppercase tracking-[0.18em] text-gold-300">Volunteer &amp; mission</div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Location password" hint="The volunteer enters this to take the location.">
                <Input value={s.password} onChange={(e) => setS({ ...s, password: e.target.value })} />
              </Field>
              <Field label="Approx. minutes per team">
                <Input type="number" value={s.expected_minutes} onChange={(e) => setS({ ...s, expected_minutes: Number(e.target.value) })} />
              </Field>
              <Field label="Suggested max points">
                <Input type="number" value={s.max_points} onChange={(e) => setS({ ...s, max_points: Number(e.target.value) })} />
              </Field>
            </div>
            <Field label="Mission title">
              <Input value={s.mission_title} onChange={(e) => setS({ ...s, mission_title: e.target.value })} />
            </Field>
            <div className="space-y-3 rounded-md border border-ink-600 bg-ink-900/60 p-3">
              <Toggle
                checked={s.staged}
                onChange={(v) => {
                  setS({ ...s, staged: v })
                  // a first, empty stage to start typing in
                  if (v && stages.length === 0) setStages([newDraftStage()])
                }}
                label="Mission has stages"
              />
              <p className="text-xs text-parch-500">
                {s.staged
                  ? 'The team is given one stage at a time. The volunteer taps "Move to next stage" until the last stage, then marks the stage completed. The mission title above names the whole mission; the points and the time (if timed) belong to the whole mission.'
                  : 'Off: one mission with the details below, as always.'}
              </p>
            </div>
            {s.staged ? (
              <FieldBlock
                label="Stages"
                hint="In the order teams meet them. A team only ever sees the stages it has reached; the next one opens when the volunteer moves it on."
              >
                <StagesEditor stages={stages} onChange={setStages} />
              </FieldBlock>
            ) : (
              <FieldBlock label="Mission details" hint="Revealed to the whole team only when the volunteer marks them as served. Pictures are fine.">
                <RichTextEditor value={s.mission_details} onChange={(html) => setS({ ...s, mission_details: html })} minHeight="8rem" placeholder="What the team must do…" />
              </FieldBlock>
            )}

            <div className="space-y-3 rounded-md border border-ink-600 bg-ink-900/60 p-3">
              <Toggle checked={s.timed} onChange={(v) => setS({ ...s, timed: v })} label="Time-tracked mission" />
              <p className="text-xs text-parch-500">
                {s.timed
                  ? 'When the team reveals the mission, a reading countdown starts. When it ends, the team is told its mission time starts and a second countdown runs. The volunteer sees both, and the countdown disappears when the stage is completed or the time runs out.'
                  : 'Off: no time limit. The team can take as long as it needs, until the volunteer marks the stage completed.'}
              </p>
              {s.timed && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <DurationField
                    label="Reading time"
                    hint="How long the team has to read the mission before the clock starts. 0 starts it at once."
                    seconds={s.reading_seconds}
                    onChange={(n) => setS({ ...s, reading_seconds: n })}
                  />
                  <DurationField
                    label="Mission time"
                    hint="How long the team has to complete the mission."
                    seconds={s.mission_seconds}
                    onChange={(n) => setS({ ...s, mission_seconds: n })}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button loading={busy} onClick={() => void save()}>
              Save location
            </Button>
            {savedAt && <span className="text-sm text-emerald-400">Saved</span>}
            <Button variant="danger" className="ml-auto" onClick={() => setConfirmDelete(true)}>
              <TrashIcon width={14} height={14} /> Delete location
            </Button>
          </div>

          <HintsEditor locationId={loc.id} hints={hints} settings={settings} onChanged={onChanged} setError={setError} />
        </div>
      )}

      <ConfirmModal
        open={confirmDelete}
        danger
        title={`Delete ${loc.name}?`}
        body="Its hints, mission and any team progress here will be removed."
        confirmLabel="Delete"
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false)
          void remove()
        }}
      />
    </Card>
  )
}

/** A length of time in minutes and seconds, kept as a total number of seconds. */
function DurationField({
  label,
  hint,
  seconds,
  onChange,
}: {
  label: string
  hint: string
  seconds: number
  onChange: (seconds: number) => void
}) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return (
    <FieldBlock label={label} hint={hint}>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={0}
          inputMode="numeric"
          value={mins}
          aria-label={`${label}, minutes`}
          onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)) * 60 + secs)}
        />
        <span className="text-xs text-parch-500">min</span>
        <Input
          type="number"
          min={0}
          max={59}
          inputMode="numeric"
          value={secs}
          aria-label={`${label}, seconds`}
          onChange={(e) => onChange(mins * 60 + Math.min(Math.max(Math.floor(Number(e.target.value) || 0), 0), 59))}
        />
        <span className="text-xs text-parch-500">sec</span>
      </div>
    </FieldBlock>
  )
}

function HintsEditor({
  locationId,
  hints,
  settings,
  onChanged,
  setError,
}: {
  locationId: string
  hints: HintRow[]
  settings: EventSettings
  onChanged: () => Promise<void>
  setError: (m: string | null) => void
}) {
  const [adding, setAdding] = useState(false)

  async function add() {
    setAdding(true)
    try {
      const number = (hints.at(-1)?.number ?? 0) + 1
      await q(supabase.from('hints').insert({ location_id: locationId, number, kind: 'text', url: '', body: '' }))
      await onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add hint')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="font-display text-sm uppercase tracking-[0.18em] text-gold-300">Hints</div>
        <Button size="sm" variant="secondary" loading={adding} onClick={() => void add()}>
          Add hint
        </Button>
      </div>
      {hints.length === 0 && <p className="text-sm text-parch-500">No hints for this location.</p>}
      {hints.map((h) => (
        <HintItem key={h.id} hint={h} cost={settings.hint_costs[Math.min(Math.max(h.number, 1), 4) - 1] ?? 0} onChanged={onChanged} setError={setError} />
      ))}
    </div>
  )
}

const HINT_KINDS = [
  { kind: 'text', label: 'Text', Icon: TextIcon },
  { kind: 'image', label: 'Media', Icon: ImageIcon },
  { kind: 'location', label: 'Location', Icon: PinIcon },
] as const

function HintItem({
  hint,
  cost,
  onChanged,
  setError,
}: {
  hint: HintRow
  cost: number
  onChanged: () => Promise<void>
  setError: (m: string | null) => void
}) {
  const [kind, setKind] = useState(hint.kind)
  const [url, setUrl] = useState(hint.url)
  const [body, setBody] = useState(hint.body ?? '')
  const [busy, setBusy] = useState(false)
  const dirty = kind !== hint.kind || url !== hint.url || body !== (hint.body ?? '')
  const filled = kind === 'text' ? body.trim().length > 0 : url.trim().length > 0

  async function save() {
    setBusy(true)
    try {
      await q(supabase.from('hints').update({ kind, url: url.trim(), body: body.trim() }).eq('id', hint.id))
      await onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save hint')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    try {
      await q(supabase.from('hints').delete().eq('id', hint.id))
      await onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete hint')
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-ink-600 bg-ink-900/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-parch-50">
          Hint {hint.number} <Badge tone="gold">−{cost} pts</Badge>
        </div>
        <div className="flex rounded-md border border-ink-600 p-0.5">
          {HINT_KINDS.map(({ kind: k, label, Icon }) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={cx(
                'flex items-center gap-1.5 rounded px-3 py-1 text-xs',
                kind === k ? 'bg-gold-400 text-ink-950' : 'text-parch-300',
              )}
            >
              <Icon width={13} height={13} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {kind === 'text' && (
        <Field label="Hint text" hint="Shown to the whole team once revealed.">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Think of a place where kings sit but never rule." className="min-h-20" />
        </Field>
      )}
      {kind === 'image' && (
        <Field label="Media link" hint="An image link, or a video or audio file link (.mp4, .webm, .mp3).">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/photo.jpg" />
        </Field>
      )}
      {kind === 'location' && (
        <Field label="Google Maps link">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://maps.app.goo.gl/…" />
        </Field>
      )}

      <div className="flex gap-2">
        <Button size="sm" loading={busy} disabled={!dirty || !filled} onClick={() => void save()}>
          Save hint
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void remove()}>
          Delete
        </Button>
      </div>
    </div>
  )
}
