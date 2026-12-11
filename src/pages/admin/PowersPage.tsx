import { useState } from 'react'
import { PowerEmblem, PowerGem } from '../../components/PowerEmblem'
import { StoneColorPicker } from '../../components/StoneColorPicker'
import { STONE_SWATCHES } from '../../lib/powerStyle'
import { Badge, Button, Card, ConfirmModal, Field, FieldBlock, Input, Select, SectionTitle, Toggle } from '../../components/ui'
import { q } from '../../lib/adminData'
import { rpc, supabase } from '../../lib/supabase'
import { byPowerOrder } from '../../lib/types'
import type { PowerRow, TeamPowerRow, TeamRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { ErrorLine, PageHeader, RequireEvent } from './shared'

const byOrder = byPowerOrder
/** Powers nothing in the app acts on: the control room honours them in person and ticks them off. */
const listedOnly = (p: PowerRow) => p.key === 'death_eaters' || p.key === 'head_start' || p.is_custom
/** Acts by itself, all the time: there is nothing to assign uses of or to tick off. */
const passive = (p: PowerRow) => p.key === 'wait_times'

export function PowersPage() {
  return <RequireEvent>{(event) => <PowersInner eventId={event.id} eventName={event.name} />}</RequireEvent>
}

/** The powers of this event, and which team holds which for how many points. Nothing else. */
function PowersInner({ eventId, eventName }: { eventId: string; eventName: string }) {
  const { data, refresh, error: loadError } = useLive(
    async () => {
      const [powers, teams, held] = await Promise.all([
        q<PowerRow[]>(supabase.from('powers').select('*').eq('event_id', eventId)),
        q<TeamRow[]>(supabase.from('teams').select('*').eq('event_id', eventId).order('name')),
        q<TeamPowerRow[]>(supabase.from('team_powers').select('*').eq('event_id', eventId)),
      ])
      return { powers: [...powers].sort(byOrder), teams, held }
    },
    ['ops'],
  )
  const { busy, error, setError, run } = useAction()
  const powers = data?.powers ?? []
  const teams = data?.teams ?? []

  const [powerId, setPowerId] = useState('')
  const [teamId, setTeamId] = useState('')
  const [points, setPoints] = useState('')
  const power = powers.find((p) => p.id === powerId)

  // the "Add a power" form
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newColor, setNewColor] = useState<string>(STONE_SWATCHES[7])
  const [newPrice, setNewPrice] = useState('100')
  const [deleting, setDeleting] = useState<PowerRow | null>(null)
  const newPriceNum = Math.floor(Number(newPrice))
  const newOk = newName.trim().length > 0 && newPrice.trim() !== '' && Number.isFinite(newPriceNum) && newPriceNum >= 0

  async function createPower() {
    if (!newOk) return
    const id = await run('create', () =>
      rpc<string>('admin_create_power', {
        p_event: eventId,
        p_name: newName.trim(),
        p_description: newDesc.trim(),
        p_color: newColor,
        p_price: newPriceNum,
        p_uses: 1,
      }),
    )
    if (id !== undefined) {
      setNewName('')
      setNewDesc('')
      setNewPrice('100')
      await refresh()
    }
  }

  async function removePower() {
    const target = deleting
    setDeleting(null)
    if (!target) return
    const res = await run(`del:${target.id}`, () => rpc('admin_delete_power', { p_power: target.id }))
    if (res !== undefined) await refresh()
  }

  function pickPower(id: string) {
    setPowerId(id)
    const p = powers.find((x) => x.id === id)
    if (p) setPoints(String(p.default_price))
  }

  async function assign() {
    if (!power || !teamId) return
    const res = await run('assign', () =>
      rpc('admin_set_team_power', {
        p_team: teamId,
        p_power: power.id,
        p_price: Math.max(0, Math.floor(Number(points) || 0)),
        p_uses: power.key === 'skip_queue' ? 1 : power.default_uses,
      }),
    )
    if (res !== undefined) {
      setTeamId('')
      await refresh()
    }
  }

  async function act(key: string, fn: string, held: TeamPowerRow) {
    const res = await run(key, () => rpc(fn, { p_team: held.team_id, p_power: held.power_id }))
    if (res !== undefined) await refresh()
  }

  const rows = (data?.held ?? [])
    .map((h) => ({ h, p: powers.find((p) => p.id === h.power_id), t: teams.find((t) => t.id === h.team_id) }))
    .filter((r): r is { h: TeamPowerRow; p: PowerRow; t: TeamRow } => Boolean(r.p && r.t))
    .sort((a, b) => byOrder(a.p, b.p) || a.t.name.localeCompare(b.t.name))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Powers"
        subtitle={`${eventName}. The powers on offer, and which team holds which. The auction assigns them too, on the Auction tab.`}
      />
      <ErrorLine message={error ?? loadError} />

      <Card className="space-y-4 p-5">
        <SectionTitle>Add a power</SectionTitle>
        <div className="grid gap-5 md:grid-cols-[1fr_auto]">
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
              <Field label="Title">
                <Input value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} placeholder="Cloak of Whispers" />
              </Field>
              <Field label="Points" hint="The usual price.">
                <Input type="number" min={0} inputMode="numeric" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
              </Field>
            </div>
            <Field label="Description" hint="What teams read in their Powers list and on the auction stage.">
              <Input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="What the power lets a team do" />
            </Field>
            <FieldBlock label="Colour of the stone">
              <StoneColorPicker value={newColor} onChange={setNewColor} />
            </FieldBlock>
          </div>
          <div className="flex flex-row items-center justify-center gap-3 md:flex-col">
            <PowerGem kind="custom_new" color={newColor} rem={7} />
            <span className="max-w-[10rem] truncate text-center font-display text-sm uppercase tracking-[0.1em]" style={{ color: newColor }}>
              {newName.trim() || 'Your power'}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button loading={busy === 'create'} disabled={!newOk} onClick={() => void createPower()}>
            Add power
          </Button>
          <p className="text-xs text-parch-500">
            It has no effect inside the app. Teams see it in their Powers list, you honour it in person and tick it off with
            Mark used. It joins the auction unless you switch that off below.
          </p>
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>Assign a power</SectionTitle>
        <div className="grid gap-3 md:grid-cols-[1.4fr_1.4fr_0.7fr_auto] md:items-end">
          <Field label="Power">
            <Select value={powerId} onChange={(e) => pickPower(e.target.value)}>
              <option value="">Choose a power</option>
              {powers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Team">
            <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Choose a team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Points">
            <Input type="number" min={0} value={points} onChange={(e) => setPoints(e.target.value)} />
          </Field>
          <Button loading={busy === 'assign'} disabled={!power || !teamId || points === ''} onClick={() => void assign()}>
            Assign
          </Button>
        </div>
        <p className="text-xs text-parch-500">The points are deducted from the team now. Assigning the same pair again changes the price.</p>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 pt-4">
          <SectionTitle>Held by teams</SectionTitle>
        </div>
        <ul className="mt-3 divide-y divide-ink-700">
          {rows.length === 0 && <li className="px-5 py-4 text-sm text-parch-500">No team holds a power yet.</li>}
          {rows.map(({ h, p, t }) => (
            <li key={h.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <PowerEmblem kind={p.key} color={p.is_custom ? p.color : null} rem={2.2} />
              <div className="min-w-0 flex-1 basis-40">
                <div className="truncate text-sm text-parch-50">
                  {p.name} <span className="text-parch-500">→</span> <span className="text-gold-200">{t.name}</span>
                </div>
                <div className="text-xs text-parch-500">
                  {h.price} points · {passive(p) ? 'always active' : `${h.uses_left}/${h.uses_total} uses left`}
                </div>
              </div>
              <div className="flex gap-2">
                {listedOnly(p) && !passive(p) && (
                  <Button size="sm" variant="secondary" disabled={h.uses_left === 0} loading={busy === `use:${h.id}`} onClick={() => void act(`use:${h.id}`, 'admin_redeem_power', h)}>
                    Mark used
                  </Button>
                )}
                <Button size="sm" variant="ghost" loading={busy === `rm:${h.id}`} onClick={() => void act(`rm:${h.id}`, 'admin_remove_team_power', h)}>
                  Remove &amp; refund
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 pt-4">
          <SectionTitle>The powers of this event</SectionTitle>
          <p className="pt-2 text-xs text-parch-500">
            Switch <strong className="text-parch-300">In the auction</strong> off for a power that should not be put up on the
            Auction tab. You can still assign it to a team by hand.
          </p>
        </div>
        <ul className="mt-3 divide-y divide-ink-700">
          {powers.length === 0 && (
            <li className="px-5 py-4 text-sm text-parch-500">
              This event has no powers yet. Run migrations 0007, 0009 and 0010, or create a fresh event.
            </li>
          )}
          {powers.map((p) => (
            <PowerRule
              key={p.id}
              power={p}
              heldBy={(data?.held ?? []).filter((h) => h.power_id === p.id).length}
              onSaved={refresh}
              onDelete={() => setDeleting(p)}
              setError={setError}
            />
          ))}
        </ul>
      </Card>

      <ConfirmModal
        open={deleting !== null}
        danger
        title={`Delete ${deleting?.name ?? 'this power'}?`}
        body="The power is removed from this event for good. Nobody holds it, so no team loses points."
        confirmLabel="Delete power"
        onClose={() => setDeleting(null)}
        onConfirm={() => void removePower()}
      />
    </div>
  )
}

/**
 * One power: what it is called, what it says, its usual price and uses, and whether the auction runs
 * through it. A power the control room made also has its stone colour and can be deleted, but only
 * once no team holds it (the safer choice: nothing is removed behind a team's back, so no one
 * loses a power or a refund; use Remove & refund on the teams first).
 */
function PowerRule({
  power,
  heldBy,
  onSaved,
  onDelete,
  setError,
}: {
  power: PowerRow
  heldBy: number
  onSaved: () => Promise<void>
  onDelete: () => void
  setError: (m: string | null) => void
}) {
  const [d, setD] = useState(power)
  const [busy, setBusy] = useState(false)
  const [toggling, setToggling] = useState(false)
  const dirty =
    d.name !== power.name ||
    d.description !== power.description ||
    d.default_price !== power.default_price ||
    d.default_uses !== power.default_uses ||
    (power.is_custom && d.color !== power.color)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await q(
        supabase
          .from('powers')
          .update({
            name: d.name.trim(),
            description: d.description,
            default_price: d.default_price,
            default_uses: d.default_uses,
            ...(power.is_custom ? { color: d.color } : {}),
          })
          .eq('id', power.id),
      )
      await onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  async function setInAuction(on: boolean) {
    setToggling(true)
    setError(null)
    try {
      await q(supabase.from('powers').update({ in_auction: on }).eq('id', power.id))
      await onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setToggling(false)
    }
  }

  return (
    <li className="space-y-3 px-5 py-3">
      <div className="grid items-center gap-3 md:grid-cols-[auto_1fr_2fr_5rem_4.5rem_auto]">
        <PowerEmblem kind={power.key} color={power.is_custom ? d.color : null} rem={2.2} />
        <div className="space-y-1">
          <Input value={d.name} maxLength={60} onChange={(e) => setD({ ...d, name: e.target.value })} aria-label="Name" />
          <div className="flex flex-wrap gap-1">
            {power.is_custom && <Badge tone="gold">your power</Badge>}
            {listedOnly(power) && <Badge tone="grey">listed only</Badge>}
            {passive(power) && <Badge tone="blue">always active</Badge>}
          </div>
        </div>
        <Input value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} aria-label="Description shown to teams" />
        <Input type="number" min={0} value={d.default_price} onChange={(e) => setD({ ...d, default_price: Number(e.target.value) })} aria-label="Usual price" title="Usual price" />
        <Input
          type="number"
          min={1}
          value={power.key === 'skip_queue' ? 1 : d.default_uses}
          readOnly={power.key === 'skip_queue'}
          onChange={(e) => setD({ ...d, default_uses: Number(e.target.value) })}
          aria-label="Uses"
          title={power.key === 'skip_queue' ? 'Can only be used once' : 'Uses'}
        />
        <Button size="sm" loading={busy} disabled={!dirty || d.name.trim() === ''} onClick={() => void save()}>
          Save
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 md:pl-[3.7rem]">
        <span className={toggling ? 'opacity-60' : undefined}>
          <Toggle checked={power.in_auction} onChange={(v) => !toggling && void setInAuction(v)} label="In the auction" />
        </span>
        {power.is_custom && (
          <StoneColorPicker value={d.color ?? '#c9a24b'} onChange={(hex) => setD({ ...d, color: hex })} />
        )}
        {power.is_custom && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" disabled={heldBy > 0} onClick={onDelete}>
              Delete
            </Button>
            {heldBy > 0 && (
              <span className="text-xs text-parch-500">
                {heldBy === 1 ? '1 team holds it' : `${heldBy} teams hold it`}: use Remove &amp; refund first.
              </span>
            )}
          </div>
        )}
      </div>
    </li>
  )
}
