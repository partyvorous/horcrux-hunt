import { useEffect, useState } from 'react'
import type { AppNotification, Mood } from '../lib/types'
import { BellIcon } from './icons'
import { Button, Modal, cx } from './ui'

const dot: Record<Mood, string> = {
  info: 'bg-slate-blue',
  happy: 'bg-gold-400',
  warning: 'bg-amber-warn',
}

function ago(iso: string) {
  const s = Math.max((Date.now() - new Date(iso).getTime()) / 1000, 0)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(iso).toLocaleDateString()
}

/**
 * A bell with an unread count. Pop-up notifications fade after a few seconds and live on here, newest
 * first, until the next event. "Read" is remembered per device in localStorage.
 */
export function NotificationCenter({
  items,
  storageKey,
  className,
}: {
  items: AppNotification[] | undefined
  storageKey: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [readUpTo, setReadUpTo] = useState<number | null>(() => {
    const v = localStorage.getItem(storageKey)
    return v === null ? null : Number(v)
  })
  const list = items ?? []
  const newest = list.reduce((m, n) => Math.max(m, n.id), 0)

  // first visit on this device: what already exists counts as read, only new things are unread
  useEffect(() => {
    if (readUpTo === null && items) {
      localStorage.setItem(storageKey, String(newest))
      setReadUpTo(newest)
    }
  }, [items, newest, readUpTo, storageKey])

  // anything that arrives while the centre is open is read as it lands
  useEffect(() => {
    if (open && newest > (readUpTo ?? 0)) {
      localStorage.setItem(storageKey, String(newest))
      setReadUpTo(newest)
    }
  }, [open, newest, readUpTo, storageKey])

  const unread = list.filter((n) => n.id > (readUpTo ?? newest)).length

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        className={cx(
          'relative flex h-9 w-9 items-center justify-center rounded-full border border-gold-400/40 text-gold-300 hover:bg-gold-400/10',
          className,
        )}
      >
        <BellIcon width={17} height={17} />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-crimson-500 px-1 text-[10px] font-semibold text-parch-50">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      <Modal top open={open} onClose={() => setOpen(false)} title="Notifications" footer={<Button onClick={() => setOpen(false)}>Close</Button>}>
        {list.length === 0 ? (
          <p className="py-6 text-center font-serif text-lg italic text-parch-500">Nothing yet. Messages from the organisers land here.</p>
        ) : (
          <ol className="space-y-2">
            {list.map((n) => (
              <li key={n.id} className="flex gap-3 rounded-md border border-ink-600 bg-ink-900/60 px-3 py-2.5">
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', dot[n.mood])} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-display text-sm text-parch-50">{n.title}</span>
                    <span className="shrink-0 text-[11px] text-parch-500">{ago(n.created_at)}</span>
                  </div>
                  {n.body && <p className="mt-0.5 text-sm leading-snug text-parch-300">{n.body}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Modal>
    </>
  )
}
