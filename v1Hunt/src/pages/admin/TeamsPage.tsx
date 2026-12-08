import { useState } from 'react'
import { Badge, Button, Card, ConfirmModal, Field, Input, SectionTitle, Textarea } from '../../components/ui'
import { WhatsAppIcon } from '../../components/icons'
import { q, randomPassword } from '../../lib/adminData'
import { supabase } from '../../lib/supabase'
import type { TeamRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { ErrorLine, PageHeader, RequireEvent } from './shared'

export function TeamsPage() {
  return <RequireEvent>{(event) => <TeamsInner eventId={event.id} eventName={event.name} />}</RequireEvent>
}

function TeamsInner({ eventId, eventName }: { eventId: string; eventName: string }) {
  const { data: teams, refresh, error: loadError } = useLive(
    () => q<TeamRow[]>(supabase.from('teams').select('*').eq('event_id', eventId).order('name')),
    ['ops'],
  )
  const { busy, error, setError, run } = useAction()
  const [bulk, setBulk] = useState('')
  const [deleting, setDeleting] = useState<TeamRow | null>(null)

  async function addTeams() {
    const names = Array.from(new Set(bulk.split('\n').map((n) => n.trim()).filter(Boolean)))
    if (names.length === 0) return
    const ok = await run('add', () =>
      q(supabase.from('teams').insert(names.map((name) => ({ event_id: eventId, name, password: randomPassword() })))),
    )
    if (ok !== undefined) {
      setBulk('')
      await refresh()
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Teams"
        subtitle={`${eventName}. Enter team names first, then fill in the founder, password and WhatsApp group for each.`}
      />
      <ErrorLine message={error ?? loadError} />

      <Card className="space-y-3 p-5">
        <SectionTitle>Add teams</SectionTitle>
        <Field label="One team name per line" hint="A random password is generated for each. You can change it below.">
          <Textarea value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Gryffin Doors\nNight Owls\nMarauders'} />
        </Field>
        <Button loading={busy === 'add'} disabled={!bulk.trim()} onClick={() => void addTeams()}>
          Add teams
        </Button>
      </Card>

      <div className="space-y-3">
        {(teams ?? []).length === 0 && <Card className="p-6 text-sm text-parch-500">No teams yet.</Card>}
        {(teams ?? []).map((t) => (
          <TeamEditor key={t.id} team={t} onSaved={refresh} onDelete={() => setDeleting(t)} setError={setError} />
        ))}
      </div>

      <ConfirmModal
        open={Boolean(deleting)}
        danger
        title={`Delete ${deleting?.name}?`}
        body="This removes the team along with its members, points and progress."
        confirmLabel="Delete team"
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const t = deleting
          setDeleting(null)
          if (t) void run('del', () => q(supabase.from('teams').delete().eq('id', t.id))).then(() => refresh())
        }}
      />
    </div>
  )
}

function TeamEditor({
  team,
  onSaved,
  onDelete,
  setError,
}: {
  team: TeamRow
  onSaved: () => Promise<void>
  onDelete: () => void
  setError: (m: string | null) => void
}) {
  const [draft, setDraft] = useState(team)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const dirty =
    draft.name !== team.name ||
    draft.password !== team.password ||
    draft.founder_name !== team.founder_name ||
    draft.founder_phone !== team.founder_phone ||
    draft.whatsapp_url !== team.whatsapp_url

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await q(
        supabase
          .from('teams')
          .update({
            name: draft.name.trim(),
            password: draft.password.trim(),
            founder_name: draft.founder_name.trim(),
            founder_phone: draft.founder_phone.trim(),
            whatsapp_url: draft.whatsapp_url.trim(),
          })
          .eq('id', team.id),
      )
      await onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  const set = (patch: Partial<TeamRow>) => setDraft((d) => ({ ...d, ...patch }))
  const complete = Boolean(team.password && team.founder_name && team.whatsapp_url)

  return (
    <Card className="overflow-hidden">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left">
        <div className="min-w-0">
          <div className="font-display text-base text-parch-50">{team.name}</div>
          <div className="truncate text-xs text-parch-500">
            Founder: {team.founder_name || 'not set'} · Password: {team.password || 'not set'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {team.whatsapp_url && <WhatsAppIcon width={16} height={16} className="text-emerald-400" />}
          <Badge tone={complete ? 'green' : 'amber'}>{complete ? 'Ready' : 'Incomplete'}</Badge>
        </div>
      </button>
      {open && (
        <div className="space-y-4 border-t border-ink-700 px-5 py-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Team name">
              <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field label="Team password" hint="Shared with the team founder only.">
              <div className="flex gap-2">
                <Input value={draft.password} onChange={(e) => set({ password: e.target.value })} />
                <Button variant="secondary" onClick={() => set({ password: randomPassword() })}>
                  Generate
                </Button>
              </div>
            </Field>
            <Field label="Founder name">
              <Input value={draft.founder_name} onChange={(e) => set({ founder_name: e.target.value })} />
            </Field>
            <Field label="Founder phone">
              <Input value={draft.founder_phone} onChange={(e) => set({ founder_phone: e.target.value })} inputMode="tel" />
            </Field>
            <Field label="WhatsApp group link" className="sm:col-span-2" hint="The group invite link teams open from their dashboard.">
              <Input value={draft.whatsapp_url} onChange={(e) => set({ whatsapp_url: e.target.value })} placeholder="https://chat.whatsapp.com/…" />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button loading={busy} disabled={!dirty || !draft.name.trim()} onClick={() => void save()}>
              Save team
            </Button>
            <Button variant="ghost" onClick={() => setDraft(team)} disabled={!dirty}>
              Discard
            </Button>
            <Button variant="danger" className="ml-auto" onClick={onDelete}>
              Delete
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}
