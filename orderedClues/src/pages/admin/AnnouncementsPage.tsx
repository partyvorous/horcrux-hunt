import { useState } from 'react'
import { Button, Card, ConfirmModal, Field, Input, SectionTitle, Textarea } from '../../components/ui'
import { q } from '../../lib/adminData'
import { rpc, supabase } from '../../lib/supabase'
import type { AnnouncementRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { ErrorLine, PageHeader, RequireEvent } from './shared'

export function AnnouncementsPage() {
  return <RequireEvent>{(event) => <Inner eventId={event.id} eventName={event.name} />}</RequireEvent>
}

/** One message to everyone: every team's screen and every volunteer's screen. */
function Inner({ eventId, eventName }: { eventId: string; eventName: string }) {
  const { data, refresh, error: loadError } = useLive(
    () =>
      // the table comes from migration 0020; the page says so while it is missing
      q<AnnouncementRow[]>(supabase.from('announcements').select('*').eq('event_id', eventId).order('created_at', { ascending: false }).limit(30))
        .then((rows) => ({ rows, ready: true }))
        .catch(() => ({ rows: [] as AnnouncementRow[], ready: false })),
    ['ops'],
  )
  const { busy, error, run } = useAction()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [sent, setSent] = useState(false)

  async function send() {
    setConfirm(false)
    const res = await run('send', () => rpc('admin_announce', { p_event: eventId, p_title: title, p_body: body }))
    if (res !== undefined) {
      setTitle('')
      setBody('')
      setSent(true)
      setTimeout(() => setSent(false), 3000)
      await refresh()
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        subtitle={`${eventName}. A message to everyone at once: it pops up on every team's screen and every volunteer's screen, and stays in their notifications.`}
      />
      <ErrorLine message={error ?? loadError} />
      {data && !data.ready && (
        <ErrorLine message="The announcements table is missing. Run supabase/migrations/0020_tracking_announcements.sql in the Supabase SQL editor, then reload." />
      )}

      <Card className="space-y-4 p-5">
        <SectionTitle>New announcement</SectionTitle>
        <Field label="Headline">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Lunch is ready at the Great Hall" />
        </Field>
        <Field label="Message (optional)">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} className="min-h-24" />
        </Field>
        <div className="flex items-center gap-3">
          <Button loading={busy === 'send'} disabled={!title.trim() || !data?.ready} onClick={() => setConfirm(true)}>
            Announce to everyone
          </Button>
          {sent && <span className="text-sm text-emerald-400">Sent</span>}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 pt-4">
          <SectionTitle>Sent so far</SectionTitle>
        </div>
        <ul className="mt-3 divide-y divide-ink-700">
          {(data?.rows ?? []).length === 0 && <li className="px-5 py-4 text-sm text-parch-500">Nothing sent yet.</li>}
          {(data?.rows ?? []).map((a) => (
            <li key={a.id} className="space-y-0.5 px-5 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-parch-50">{a.title}</span>
                <span className="shrink-0 text-xs text-parch-500">{new Date(a.created_at).toLocaleString()}</span>
              </div>
              {a.body && <p className="whitespace-pre-line text-sm text-parch-300">{a.body}</p>}
            </li>
          ))}
        </ul>
      </Card>

      <ConfirmModal
        open={confirm}
        title="Announce to everyone?"
        body={
          <>
            <strong className="text-gold-300">{title.trim()}</strong> goes to every team and every volunteer right now.
          </>
        }
        confirmLabel="Announce"
        onClose={() => setConfirm(false)}
        onConfirm={() => void send()}
      />
    </div>
  )
}
