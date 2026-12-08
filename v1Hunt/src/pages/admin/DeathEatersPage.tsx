import { useState } from 'react'
import { Badge, Button, Card, ConfirmModal, Field, Input, SectionTitle, Select } from '../../components/ui'
import { q } from '../../lib/adminData'
import { supabase } from '../../lib/supabase'
import type { ClusterRow, DeathEaterRow, DeathEaterTaskRow, LocationRow, SabotageRow, TeamRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { ErrorLine, PageHeader, RequireEvent } from './shared'

export function DeathEatersPage() {
  return <RequireEvent>{(event) => <Inner eventId={event.id} eventName={event.name} />}</RequireEvent>
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })

/**
 * Death Eater tasks tied to locations, the Death Eater of each team, and what each has done.
 * A task counts as done when the volunteer completing a stage answers "yes, sabotaged".
 */
function Inner({ eventId, eventName }: { eventId: string; eventName: string }) {
  const { data, refresh, error: loadError } = useLive(
    async () => {
      const [clusters, locations, teams, eaters, tasks, sabotages] = await Promise.all([
        q<ClusterRow[]>(supabase.from('clusters').select('*').eq('event_id', eventId).order('position')),
        q<LocationRow[]>(supabase.from('locations').select('*').eq('event_id', eventId).order('position')),
        q<TeamRow[]>(supabase.from('teams').select('*').eq('event_id', eventId).order('name')),
        // these tables come from migration 0019; the page says so while they are missing
        q<DeathEaterRow[]>(supabase.from('death_eaters').select('*').eq('event_id', eventId)).catch(() => null),
        q<DeathEaterTaskRow[]>(supabase.from('death_eater_tasks').select('*').eq('event_id', eventId).order('created_at')).catch(() => null),
        q<SabotageRow[]>(supabase.from('death_eater_sabotages').select('*').eq('event_id', eventId).order('created_at')).catch(() => null),
      ])
      return { clusters, locations, teams, eaters, tasks, sabotages, ready: tasks !== null }
    },
    ['ops', 'global'],
  )
  const { busy, error, run } = useAction()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [locationId, setLocationId] = useState('')
  const [removing, setRemoving] = useState<DeathEaterTaskRow | null>(null)

  const clusters = data?.clusters ?? []
  const locations = data?.locations ?? []
  const teams = data?.teams ?? []
  const eaters = data?.eaters ?? []
  const tasks = data?.tasks ?? []
  const sabotages = data?.sabotages ?? []

  const placeName = (id: string | null) => {
    const l = locations.find((x) => x.id === id)
    if (!l) return null
    return `${clusters.find((c) => c.id === l.cluster_id)?.name ?? ''} · ${l.name}`.replace(/^ · /, '')
  }
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? 'A team'

  async function addTask() {
    const res = await run('add', () =>
      q(
        supabase.from('death_eater_tasks').insert({
          event_id: eventId,
          title: title.trim(),
          description: description.trim(),
          location_id: locationId || null,
        }),
      ),
    )
    if (res !== undefined) {
      setTitle('')
      setDescription('')
      setLocationId('')
      await refresh()
    }
  }

  async function mapTask(task: DeathEaterTaskRow, location: string) {
    const res = await run(`map:${task.id}`, () =>
      q(supabase.from('death_eater_tasks').update({ location_id: location || null }).eq('id', task.id)),
    )
    if (res !== undefined) await refresh()
  }

  async function removeTask() {
    if (!removing) return
    const id = removing.id
    setRemoving(null)
    const res = await run('rm', () => q(supabase.from('death_eater_tasks').delete().eq('id', id)))
    if (res !== undefined) await refresh()
  }

  async function saveEater(team: TeamRow, name: string) {
    const trimmed = name.trim()
    const res = await run(`de:${team.id}`, () =>
      trimmed
        ? q(supabase.from('death_eaters').upsert({ event_id: eventId, team_id: team.id, name: trimmed }, { onConflict: 'team_id' }))
        : q(supabase.from('death_eaters').delete().eq('team_id', team.id)),
    )
    if (res !== undefined) await refresh()
  }

  const locationOptions = clusters.map((c) => (
    <optgroup key={c.id} label={c.name}>
      {locations
        .filter((l) => l.cluster_id === c.id)
        .map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
    </optgroup>
  ))

  // who has done what, one block per team that has a Death Eater or a sabotage on record
  const record = teams
    .map((team) => ({
      team,
      eater: eaters.find((e) => e.team_id === team.id),
      done: sabotages.filter((s) => s.team_id === team.id),
    }))
    .filter((r) => r.eater || r.done.length > 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Death Eaters"
        subtitle={`${eventName}. List the Death Eater tasks, tie each to a location, and enter the Death Eater of every team. When a volunteer completes a stage at a location with a Death Eater task, they say whether the Death Eater sabotaged; "yes" is recorded here.`}
      />
      <ErrorLine message={error ?? loadError} />
      {data && !data.ready && (
        <ErrorLine message="The Death Eater tables are missing. Run supabase/migrations/0019_death_eaters.sql in the Supabase SQL editor, then reload." />
      )}

      <Card className="space-y-4 p-5">
        <SectionTitle>Tasks and where they happen</SectionTitle>
        <div className="grid gap-3 md:grid-cols-[1fr_1.4fr_1fr_auto] md:items-end">
          <Field label="Task">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Steal the team's map" />
          </Field>
          <Field label="Details for the volunteer (optional)">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label="Location">
            <Select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              <option value="">Not tied yet</option>
              {locationOptions}
            </Select>
          </Field>
          <Button loading={busy === 'add'} disabled={!title.trim() || !data?.ready} onClick={() => void addTask()}>
            Add task
          </Button>
        </div>

        <ul className="divide-y divide-ink-700 rounded-md border border-ink-700">
          {tasks.length === 0 && <li className="px-4 py-3 text-sm text-parch-500">No tasks yet.</li>}
          {tasks.map((t) => {
            const done = sabotages.filter((s) => s.task_id === t.id)
            return (
              <li key={t.id} className="grid items-center gap-3 px-4 py-3 md:grid-cols-[1.4fr_1.2fr_1.2fr_auto]">
                <div className="min-w-0">
                  <div className="truncate text-sm text-parch-50">{t.title}</div>
                  {t.description && <div className="truncate text-xs text-parch-500">{t.description}</div>}
                </div>
                <Select
                  value={t.location_id ?? ''}
                  onChange={(e) => void mapTask(t, e.target.value)}
                  aria-label={`Location for ${t.title}`}
                >
                  <option value="">Not tied yet</option>
                  {locationOptions}
                </Select>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {done.length === 0 ? (
                    <span className="text-parch-500">Not done by anyone yet</span>
                  ) : (
                    <>
                      <Badge tone="red">{done.length} done</Badge>
                      <span className="text-parch-300">{done.map((s) => teamName(s.team_id)).join(', ')}</span>
                    </>
                  )}
                </div>
                <Button size="sm" variant="ghost" onClick={() => setRemoving(t)}>
                  Remove
                </Button>
              </li>
            )
          })}
        </ul>
        {tasks.some((t) => !t.location_id) && (
          <p className="text-xs text-parch-500">Tasks not tied to a location never ask volunteers anything.</p>
        )}
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>The Death Eater of each team</SectionTitle>
        {teams.length === 0 && <p className="text-sm text-parch-500">Add teams first.</p>}
        <ul className="grid gap-3 md:grid-cols-2">
          {teams.map((team) => (
            <EaterRow
              key={team.id}
              team={team}
              current={eaters.find((e) => e.team_id === team.id)?.name ?? ''}
              saving={busy === `de:${team.id}`}
              disabled={!data?.ready}
              onSave={(name) => saveEater(team, name)}
            />
          ))}
        </ul>
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>What the Death Eaters have done</SectionTitle>
        {record.length === 0 && <p className="text-sm text-parch-500">Nothing yet. Sabotages appear here as volunteers report them.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {record.map(({ team, eater, done }) => (
            <div key={team.id} className="space-y-2 rounded-lg border border-ink-600 bg-ink-900/50 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-display text-base text-gold-300">{eater?.name ?? 'No Death Eater entered'}</div>
                  <div className="text-xs text-parch-500">in {team.name}</div>
                </div>
                <Badge tone={done.length > 0 ? 'red' : 'grey'}>
                  {done.length} of {tasks.length} done
                </Badge>
              </div>
              {done.length === 0 ? (
                <p className="text-sm text-parch-500">No task completed yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {done.map((s) => {
                    const task = tasks.find((t) => t.id === s.task_id)
                    return (
                      <li key={s.id} className="text-sm">
                        <span className="text-parch-50">{task?.title ?? 'A task'}</span>
                        <span className="text-parch-500">
                          {' '}
                          · {placeName(s.location_id) ?? 'a location'} · {clock(s.created_at)}
                          {s.marked_by ? ` · by ${s.marked_by}` : ''}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      </Card>

      <ConfirmModal
        open={Boolean(removing)}
        danger
        title="Remove this task?"
        body={`"${removing?.title ?? ''}" is removed, along with any record of teams having done it.`}
        confirmLabel="Remove"
        onClose={() => setRemoving(null)}
        onConfirm={() => void removeTask()}
      />
    </div>
  )
}

/** A team and the name of its Death Eater. Leave it empty and save to take the Death Eater away. */
function EaterRow({
  team,
  current,
  saving,
  disabled,
  onSave,
}: {
  team: TeamRow
  current: string
  saving: boolean
  disabled: boolean
  onSave: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(current)
  const [seen, setSeen] = useState(current)
  // follow saved changes from elsewhere without clobbering what is being typed
  if (current !== seen) {
    setSeen(current)
    setName(current)
  }
  return (
    <li className="grid grid-cols-[1fr_1.4fr_auto] items-center gap-2">
      <span className="truncate text-sm text-parch-100">{team.name}</span>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Death Eater's name" aria-label={`Death Eater of ${team.name}`} />
      <Button size="sm" variant="secondary" loading={saving} disabled={disabled || name.trim() === current} onClick={() => void onSave(name)}>
        Save
      </Button>
    </li>
  )
}
