import { useMemo, useState } from 'react'
import { Badge, Button, Card, Field, Input, Notice, Select, SectionTitle, Textarea, cx } from '../../components/ui'
import { q } from '../../lib/adminData'
import { formatSigned } from '../../lib/points'
import { rpc, supabase } from '../../lib/supabase'
import type { LedgerRow, Mood, StandingRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { td, th, ErrorLine, PageHeader, RequireEvent } from './shared'

export function PointsPage() {
  return <RequireEvent>{(event) => <PointsInner eventId={event.id} eventName={event.name} />}</RequireEvent>
}

function PointsInner({ eventId, eventName }: { eventId: string; eventName: string }) {
  const { data, refresh, error: loadError } = useLive(
    async () => {
      const [teams, ledger] = await Promise.all([
        q<StandingRow[]>(supabase.from('team_standings').select('*').eq('event_id', eventId).order('name')),
        q<LedgerRow[]>(
          supabase.from('ledger').select('*').eq('event_id', eventId).order('id', { ascending: false }).limit(150),
        ),
      ])
      return { teams, ledger }
    },
    ['ops'],
  )
  const { busy, error, setError, run } = useAction()
  const [selected, setSelected] = useState<string[]>([])
  const [mode, setMode] = useState<'add' | 'deduct'>('add')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [done, setDone] = useState<string | null>(null)

  const [bMood, setBMood] = useState<Mood>('info')
  const [bTitle, setBTitle] = useState('')
  const [bBody, setBBody] = useState('')
  const [filter, setFilter] = useState('')

  const teams = useMemo(() => data?.teams ?? [], [data?.teams])
  const nameOf = useMemo(() => new Map(teams.map((t) => [t.team_id, t.name])), [teams])
  const toggle = (id: string) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  const allSelected = teams.length > 0 && selected.length === teams.length

  async function apply() {
    const n = Math.floor(Number(amount))
    if (!n || n <= 0) {
      setError('Enter a positive number of points.')
      return
    }
    const res = await run('adjust', () =>
      rpc('admin_adjust_points', { p_teams: selected, p_delta: mode === 'add' ? n : -n, p_reason: reason }),
    )
    if (res !== undefined) {
      setDone(`${mode === 'add' ? 'Added' : 'Deducted'} ${n} points ${mode === 'add' ? 'to' : 'from'} ${selected.length} team(s). They have been notified.`)
      setAmount('')
      setReason('')
      await refresh()
    }
  }

  async function broadcast() {
    const res = await run('notify', () =>
      rpc('admin_notify', {
        p_event: eventId,
        p_teams: selected,
        p_mood: bMood,
        p_title: bTitle,
        p_body: bBody,
      }),
    )
    if (res !== undefined) {
      setDone(`Message sent to ${selected.length === 0 ? 'all teams' : `${selected.length} team(s)`}.`)
      setBTitle('')
      setBBody('')
    }
  }

  const ledger = (data?.ledger ?? []).filter((l) => !filter || l.team_id === filter)

  return (
    <div className="space-y-6">
      <PageHeader title="Points" subtitle={`${eventName}. Adjust scores and message teams. Teams are notified with the reason you give.`} />
      <ErrorLine message={error ?? loadError} />
      {done && (
        <div onClick={() => setDone(null)}>
          <Notice tone="success">{done}</Notice>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card className="space-y-3 p-5">
          <SectionTitle
            aside={
              <button
                className="text-xs text-gold-300 underline"
                onClick={() => setSelected(allSelected ? [] : teams.map((t) => t.team_id))}
              >
                {allSelected ? 'Clear' : 'Select all'}
              </button>
            }
          >
            Teams
          </SectionTitle>
          <ul className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
            {teams.map((t) => (
              <li key={t.team_id}>
                <label
                  className={cx(
                    'flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm',
                    selected.includes(t.team_id) ? 'border-gold-400/60 bg-gold-400/10' : 'border-ink-600 bg-ink-900/60',
                  )}
                >
                  <input type="checkbox" checked={selected.includes(t.team_id)} onChange={() => toggle(t.team_id)} className="accent-[#c9a24b]" />
                  <span className="flex-1 truncate text-parch-100">{t.name}</span>
                  <span className="font-display text-parch-50">{t.points}</span>
                </label>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-6">
          <Card className="space-y-4 p-5">
            <SectionTitle>Adjust points</SectionTitle>
            <div className="flex gap-2">
              {(['add', 'deduct'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={cx(
                    'flex-1 rounded-md border px-3 py-2 text-sm capitalize',
                    mode === m
                      ? m === 'add'
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-400'
                        : 'border-crimson-500/60 bg-crimson-500/15 text-crimson-400'
                      : 'border-ink-600 text-parch-300',
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
            <Field label="Points">
              <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Reason" hint="The team sees this in their notification.">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Best team spirit at the Great Hall" />
            </Field>
            <Button
              loading={busy === 'adjust'}
              disabled={selected.length === 0 || !amount || !reason.trim()}
              onClick={() => void apply()}
            >
              {mode === 'add' ? 'Add' : 'Deduct'} for {selected.length} team(s)
            </Button>
          </Card>

          <Card className="space-y-4 p-5">
            <SectionTitle>Message teams</SectionTitle>
            <p className="text-xs text-parch-500">Sends to the selected teams, or every team when none are selected.</p>
            <Field label="Mood">
              <Select value={bMood} onChange={(e) => setBMood(e.target.value as Mood)}>
                <option value="info">Info</option>
                <option value="happy">Happy</option>
                <option value="warning">Warning</option>
              </Select>
            </Field>
            <Field label="Title">
              <Input value={bTitle} onChange={(e) => setBTitle(e.target.value)} />
            </Field>
            <Field label="Message">
              <Textarea value={bBody} onChange={(e) => setBBody(e.target.value)} className="min-h-20" />
            </Field>
            <Button variant="secondary" loading={busy === 'notify'} disabled={!bTitle.trim()} onClick={() => void broadcast()}>
              Send message
            </Button>
          </Card>
        </div>
      </div>

      <Card className="overflow-x-auto">
        <div className="flex items-center justify-between gap-3 border-b border-ink-700 px-5 py-3">
          <SectionTitle>Ledger</SectionTitle>
          <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="!w-auto !py-1.5 text-xs">
            <option value="">All teams</option>
            {teams.map((t) => (
              <option key={t.team_id} value={t.team_id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        <table className="w-full min-w-[640px]">
          <thead className="border-b border-ink-700">
            <tr>
              <th className={th}>Time</th>
              <th className={th}>Team</th>
              <th className={th}>Change</th>
              <th className={th}>Type</th>
              <th className={th}>Reason</th>
              <th className={th}>By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-700">
            {ledger.length === 0 && (
              <tr>
                <td className={td} colSpan={6}>
                  <span className="text-parch-500">Nothing recorded yet.</span>
                </td>
              </tr>
            )}
            {ledger.map((l) => (
              <tr key={l.id}>
                <td className={cx(td, 'whitespace-nowrap text-parch-500')}>{new Date(l.created_at).toLocaleTimeString()}</td>
                <td className={td}>{nameOf.get(l.team_id) ?? '—'}</td>
                <td className={cx(td, 'font-display', l.delta >= 0 ? 'text-emerald-400' : 'text-crimson-400')}>
                  {formatSigned(l.delta)}
                </td>
                <td className={td}>
                  <Badge>{l.kind.replace('_', ' ')}</Badge>
                </td>
                <td className={td}>{l.reason}</td>
                <td className={cx(td, 'text-parch-500')}>{l.created_by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
