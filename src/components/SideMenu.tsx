import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { lockScroll } from '../lib/scrollLock'
import { CloseIcon, MenuIcon } from './icons'
import { cx } from './ui'

/** The hamburger that opens a side menu. Headers on phones keep only what matters and tuck the rest here. */
export function MenuButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      onClick={onClick}
      aria-label="Open menu"
      className={cx(
        'flex h-9 w-9 items-center justify-center rounded-full border border-gold-400/30 text-gold-300 hover:bg-gold-400/10',
        className,
      )}
    >
      <MenuIcon width={20} height={20} />
    </button>
  )
}

/** A panel that slides in from the right with a title and whatever the persona needs. */
export function SideMenu({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  subtitle?: ReactNode
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const unlock = lockScroll()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      unlock()
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[57]" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="absolute inset-0 bg-ink-950/75 backdrop-blur-sm" onClick={onClose} />
      <div className="animate-drawer-in absolute inset-y-0 right-0 w-[min(20rem,86vw)]">
      <aside className="frame flex h-full w-full flex-col bg-ink-850 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-gold-400/15 px-5 py-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg text-gold-300">{title}</h2>
            {subtitle && <p className="truncate text-xs text-parch-500">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close menu"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-parch-300 hover:bg-white/5"
          >
            <CloseIcon width={18} height={18} />
          </button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto px-3 py-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </aside>
      </div>
    </div>
  )
}

const itemClass =
  'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm text-parch-100 transition-colors hover:bg-white/5'

/** One row of the menu: a button, or a link when given an href. */
export function MenuItem({
  icon,
  label,
  hint,
  onClick,
  href,
  danger = false,
  active = false,
}: {
  icon?: ReactNode
  label: ReactNode
  hint?: ReactNode
  onClick?: () => void
  href?: string
  danger?: boolean
  active?: boolean
}) {
  const body = (
    <>
      {icon && <span className={cx('shrink-0', danger ? 'text-crimson-400' : 'text-gold-300')}>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {hint && <span className="block truncate text-xs text-parch-500">{hint}</span>}
      </span>
    </>
  )
  const cls = cx(itemClass, danger && 'text-crimson-400', active && 'bg-gold-400/10 text-gold-300')
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls} onClick={onClick}>
      {body}
    </a>
  ) : (
    <button className={cls} onClick={onClick}>
      {body}
    </button>
  )
}

export function MenuDivider() {
  return <div className="my-2 border-t border-ink-700" />
}
