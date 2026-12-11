import { useEffect, useMemo, useState } from 'react'
import { AuctionResults, AuctionStage, StageFrame, VeiledStage } from '../../components/AuctionStage'
import type { StageOutcome } from '../../components/AuctionStage'
import { Badge, Button, Card, ConfirmModal, Field, Input, Notice, SectionTitle, cx } from '../../components/ui'
import { q } from '../../lib/adminData'
import { rpc, supabase } from '../../lib/supabase'
import { byPowerOrder } from '../../lib/types'
import type { PowerAuctionRow, PowerRow, StandingRow, TeamPowerRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useStageScale } from '../../lib/useStageScale'
import { useLive } from '../../lib/useLive'
import { ErrorLine, RequireEvent } from './shared'

export function AuctionPage() {
  return <RequireEvent>{(event) => <AuctionInner eventId={event.id} />}</RequireEvent>
}

const byOrder = byPowerOrder

/**
 * The auction is run from, and shown on, this page: the power on the block takes centre stage and
 * the controls sit beside it. Begin, then for each power say who bought it and for how many points
 * (or that nobody did) and unveil the next.
 */
function AuctionInner({ eventId }: { eventId: string }) {
  useStageScale()
  const { data, refresh, error: loadError } = useLive(
    async () => {
      const [powers, teams, owned, auction] = await Promise.all([
        q<PowerRow[]>(supabase.from('powers').select('*').eq('event_id', eventId)),
        q<StandingRow[]>(supabase.from('team_standings').select('*').eq('event_id', eventId).order('name')),
        q<TeamPowerRow[]>(supabase.from('team_powers').select('*').eq('event_id', eventId)),
        // the auction table comes from migration 0013; without it the page explains what to run
        q<PowerAuctionRow[]>(supabase.from('power_auctions').select('*').eq('event_id', eventId)).catch(() => null),
      ])
      return { powers: [...powers].sort(byOrder), teams, owned, auction: auction?.[0] ?? null, auctionReady: auction !== null }
    },
    ['ops'],
  )
  const { busy, error, run } = useAction()

  const powers = useMemo(() => data?.powers ?? [], [data?.powers])
  // the auction runs only through the powers switched on for it on the Powers tab
  const auctionPowers = useMemo(() => powers.filter((p) => p.in_auction), [powers])
  const teams = data?.teams ?? []
  const owned = data?.owned ?? []
  const auction = data?.auction ?? null
  const running = auction?.status === 'running'
  const current = running && auction ? powers.find((p) => p.id === auction.power_ids[auction.current_index]) : undefined

  const [teamId, setTeamId] = useState<string | null>(null)
  const [price, setPrice] = useState('')
  /** powers passed over with "No team bought" in this session */
  const [unsold, setUnsold] = useState<Set<string>>(new Set())
  const [confirmEnd, setConfirmEnd] = useState(false)

  useEffect(() => {
    // each new power on the block starts with its usual price and no team picked
    setTeamId(null)
    setPrice(current ? String(current.default_price) : '')
  }, [current?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const soldRow = current ? owned.find((o) => o.power_id === current.id) : undefined
  const soldTo = soldRow ? teams.find((t) => t.team_id === soldRow.team_id) : undefined
  const passed = Boolean(current && !soldRow && unsold.has(current.id))
  const team = teams.find((t) => t.team_id === teamId)
  const priceNum = Math.floor(Number(price))
  const priceOk = Number.isFinite(priceNum) && priceNum >= 0

  const outcome: StageOutcome = soldRow
    ? { kind: 'sold', id: soldRow.id, team: soldTo?.name ?? 'A team', price: soldRow.price }
    : passed
      ? { kind: 'unsold' }
      : null

  async function begin() {
    await run('begin', () => rpc('admin_auction_start', { p_event: eventId, p_power_ids: auctionPowers.map((p) => p.id) }))
    await refresh()
  }

  async function sell() {
    if (!team) return
    const res = await run('sell', () =>
      rpc('admin_auction_sell', { p_event: eventId, p_team: team.team_id, p_price: priceNum, p_advance: false }),
    )
    if (res !== undefined) {
      setTeamId(null)
      await refresh()
    }
  }

  async function step(delta: number) {
    await run('step', () => rpc('admin_auction_step', { p_event: eventId, p_delta: delta }))
    await refresh()
  }

  async function end() {
    setConfirmEnd(false)
    await run('end', () => rpc('admin_auction_end', { p_event: eventId }))
    await refresh()
  }

  // powers in the auction, plus any other power a team ended up holding
  const results = powers
    .filter((power) => power.in_auction || owned.some((o) => o.power_id === power.id))
    .map((power) => ({
    power,
    buyers: owned
      .filter((o) => o.power_id === power.id)
      .map((o) => ({ team: teams.find((t) => t.team_id === o.team_id)?.name ?? 'A team', price: o.price })),
    }))

  const last = auction ? auction.current_index + 1 >= auction.power_ids.length : false
  const notReady = !data
    ? 'Loading…'
    : !data.auctionReady
      ? 'The auction table is missing: run supabase/migrations/0013_power_auction.sql in the Supabase SQL editor, then reload.'
      : powers.length === 0
        ? 'This event has no powers yet. Run migrations 0007, 0009 and 0010, or create a fresh event.'
        : auctionPowers.length === 0
          ? 'No power is marked "In the auction". Switch some on in the Powers tab, then come back.'
          : teams.length === 0
          ? 'Add teams on the Teams tab first.'
          : null

  return (
    <div className="space-y-4">
      <ErrorLine message={error ?? loadError} />

      {/* ---- running: the power on the block, and the desk */}
      {running && auction && current && (
        <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
          <StageFrame>
            <AuctionStage power={current} outcome={outcome} />
          </StageFrame>

          <Card className="space-y-4 self-start p-5">
            <SectionTitle aside={<Badge tone="gold">Power {auction.current_index + 1} of {auction.power_ids.length}</Badge>}>
              {soldRow || passed ? 'Settled' : 'Who bought it?'}
            </SectionTitle>

            {soldRow || passed ? (
              <>
                <p className="font-serif text-xl italic text-parch-100">
                  {soldRow ? (
                    <>
                      Sold to <span className="gold-text not-italic">{soldTo?.name ?? 'a team'}</span> for{' '}
                      <span className="gold-text not-italic">{soldRow.price}</span> points.
                    </>
                  ) : (
                    'No team bought this power.'
                  )}
                </p>
                <Button size="lg" className="w-full" loading={busy === 'step'} onClick={() => void step(1)}>
                  {last ? 'Finish the auction' : 'Unveil next power'}
                </Button>
              </>
            ) : (
              <>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {teams.map((t) => {
                    const short = priceOk && priceNum > t.points
                    return (
                      <li key={t.team_id}>
                        <button
                          onClick={() => setTeamId(t.team_id)}
                          className={cx(
                            'flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left',
                            teamId === t.team_id
                              ? 'border-gold-400/80 bg-gold-400/15'
                              : 'border-ink-600 bg-ink-900/60 hover:border-gold-400/40',
                          )}
                        >
                          <span className="min-w-0 truncate text-sm text-parch-50">{t.name}</span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {short && <Badge tone="amber">short</Badge>}
                            <span className="font-display text-gold-300">{t.points}</span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <Field label="Points">
                    <Input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
                  </Field>
                  <div className="flex gap-1.5">
                    {[10, 50].map((n) => (
                      <Button key={n} variant="secondary" size="sm" onClick={() => setPrice(String((Number(price) || 0) + n))}>
                        +{n}
                      </Button>
                    ))}
                  </div>
                </div>
                {team && priceOk && priceNum > team.points && (
                  <Notice tone="warning">
                    {team.name} has {team.points} points, so this leaves them on {team.points - priceNum}.
                  </Notice>
                )}
                <Button size="lg" className="w-full" loading={busy === 'sell'} disabled={!team || !priceOk} onClick={() => void sell()}>
                  {team ? `Sold to ${team.name} for ${priceOk ? priceNum : 0} points` : 'Choose the team that bought it'}
                </Button>
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => current && setUnsold((cur) => new Set(cur).add(current.id))}
                >
                  No team bought
                </Button>
              </>
            )}

            <div className="flex items-center justify-between border-t border-ink-700 pt-3">
              <Button variant="ghost" size="sm" disabled={auction.current_index === 0} loading={busy === 'step'} onClick={() => void step(-1)}>
                Previous power
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmEnd(true)}>
                End auction
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* ---- not running, nothing assigned: begin */}
      {!running && owned.length === 0 && auction?.status !== 'finished' && (
        <>
          <StageFrame>
            <VeiledStage note="The powers are unveiled one at a time. For each, say which team bought it and for how many points." />
          </StageFrame>
          <div className="flex flex-col items-center gap-3">
            <Button size="lg" loading={busy === 'begin'} disabled={notReady !== null} onClick={() => void begin()}>
              Begin auction
            </Button>
            {notReady ? (
              <p className="text-center text-sm text-amber-warn">{notReady}</p>
            ) : (
              <p className="text-center text-xs text-parch-500">
                {auctionPowers.length} of {powers.length} powers go to auction. Choose which on the{' '}
                <a className="text-gold-300 underline" href="/admin/powers">
                  Powers
                </a>{' '}
                tab.
              </p>
            )}
          </div>
        </>
      )}

      {/* ---- not running, powers already assigned: the outcome */}
      {!running && (owned.length > 0 || auction?.status === 'finished') && (
        <>
          <StageFrame>
            <AuctionResults rows={results} />
          </StageFrame>
          <p className="text-center text-sm text-parch-500">
            Powers are assigned. To change one, or to auction again, remove it on the{' '}
            <a className="text-gold-300 underline" href="/admin/powers">
              Powers
            </a>{' '}
            tab (the team is refunded).
          </p>
        </>
      )}

      <ConfirmModal
        open={confirmEnd}
        danger
        title="End the auction?"
        body="The auction stops where it is. Sales already made are kept."
        confirmLabel="End auction"
        onClose={() => setConfirmEnd(false)}
        onConfirm={() => void end()}
      />
    </div>
  )
}
