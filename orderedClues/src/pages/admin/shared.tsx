import type { ReactNode } from 'react'
import { Card, Notice } from '../../components/ui'
import type { EventRow } from '../../lib/types'
import { useAdmin } from './AdminContext'

/** Renders children only when an event exists; otherwise nudges the admin to create one. */
export function RequireEvent({ children }: { children: (event: EventRow) => ReactNode }) {
  const { event } = useAdmin()
  if (!event) {
    return (
      <Card className="p-8 text-center">
        <p className="font-serif text-xl text-parch-100">No event yet.</p>
        <p className="mt-2 text-sm text-parch-500">
          Create one on the <a className="text-gold-300 underline" href="/admin/event">Event</a> tab to begin.
        </p>
      </Card>
    )
  }
  return <>{children(event)}</>
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl text-parch-50">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-parch-500">{subtitle}</p>}
      </div>
      {actions}
    </div>
  )
}

export function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null
  return <Notice tone="error">{message}</Notice>
}

export const th = 'px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wider text-parch-500'
export const td = 'px-3 py-2.5 text-sm text-parch-100'
