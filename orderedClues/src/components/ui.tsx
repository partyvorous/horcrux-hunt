import { useEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { lockScroll } from '../lib/scrollLock'
import { audioReady, unlockAudio } from '../lib/sound'
import type { Mood } from '../lib/types'
import type { Toast } from '../lib/useNotificationFeed'
import { BellIcon } from './icons'

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

// ---------------------------------------------------------------- brand
export function Emblem({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path
        d="M32 8c9 8 15 14 15 23a15 15 0 0 1-30 0c0-9 6-15 15-23z"
        fill="none"
        stroke="#c9a24b"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path d="M32 22v26M23 33h18" stroke="#c9a24b" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}

/** Partyvorous wordmark + event title. Swap the text block for an <img> once the logo file exists. */
export function Brand({ align = 'center', small = false }: { align?: 'center' | 'left'; small?: boolean }) {
  return (
    <div className={cx('flex flex-col gap-1', align === 'center' ? 'items-center text-center' : 'items-start')}>
      <span className="font-sans text-[10px] tracking-[0.42em] uppercase text-parch-500">
        Partyvorous presents
      </span>
      <div className="flex items-center gap-2.5">
        <span className="drop-shadow-[0_0_10px_rgba(220,192,120,0.55)]">
          <Emblem size={small ? 22 : 32} />
        </span>
        <span
          className={cx(
            'gold-text font-display uppercase tracking-[0.14em]',
            small ? 'text-lg' : 'text-2xl sm:text-3xl',
          )}
        >
          The Horcrux Hunt
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- primitives
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary:
    'bg-gradient-to-b from-gold-300 to-gold-500 text-ink-950 shadow-[inset_0_1px_0_rgba(255,244,205,0.55),0_2px_16px_-2px_rgba(201,162,75,0.35)] hover:brightness-110 active:brightness-95 disabled:from-ink-600 disabled:to-ink-600 disabled:text-parch-600 disabled:shadow-none',
  secondary:
    'border border-gold-400/50 text-gold-300 shadow-[inset_0_0_14px_rgba(201,162,75,0.07)] hover:bg-gold-400/10 hover:shadow-[inset_0_0_16px_rgba(201,162,75,0.16),0_0_14px_rgba(201,162,75,0.15)] disabled:border-ink-600 disabled:text-parch-600 disabled:shadow-none',
  ghost: 'text-parch-300 hover:bg-white/5 disabled:text-parch-600',
  danger:
    'bg-crimson-500 text-parch-50 hover:bg-crimson-400 disabled:bg-ink-600 disabled:text-parch-600',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
}) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300',
        'disabled:cursor-not-allowed',
        size === 'sm' && 'px-3 py-1.5 text-xs',
        size === 'md' && 'px-4 py-2.5 text-sm',
        size === 'lg' && 'px-5 py-3.5 text-base',
        variants[variant],
        className,
      )}
    >
      {loading && <Spinner size={14} />}
      {children}
    </button>
  )
}

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="animate-spin"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function Card({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx('frame rounded-xl bg-ink-850/90 backdrop-blur-sm', className)}>
      {children}
    </div>
  )
}

const fieldClass =
  'w-full rounded-md border border-ink-600 bg-ink-900 px-3 py-2.5 text-sm text-parch-50 ' +
  'placeholder:text-parch-600 focus:border-gold-400 focus:outline-none focus:ring-1 focus:ring-gold-400/60 ' +
  'disabled:opacity-50'

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cx('block space-y-1.5', className)}>
      <span className="block text-xs font-medium uppercase tracking-wider text-parch-300">{label}</span>
      {children}
      {hint && <span className="block text-xs text-parch-500">{hint}</span>}
    </label>
  )
}

/** Like Field, but not a label: for editors with buttons inside, where a stray click must not press one. */
export function FieldBlock({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cx('block space-y-1.5', className)}>
      <span className="block text-xs font-medium uppercase tracking-wider text-parch-300">{label}</span>
      {children}
      {hint && <span className="block text-xs text-parch-500">{hint}</span>}
    </div>
  )
}

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => (
  <input {...p} className={cx(fieldClass, p.className)} />
)
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={cx(fieldClass, p.className)} />
)
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={cx(fieldClass, 'min-h-24 resize-y', p.className)} />
)

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm text-parch-100">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors',
          checked ? 'bg-gold-400' : 'bg-ink-600',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-5 w-5 rounded-full bg-parch-50 transition-all',
            checked ? 'left-[22px]' : 'left-0.5',
          )}
        />
      </button>
      {label}
    </label>
  )
}

const badgeTone = {
  gold: 'bg-gold-400/12 text-gold-300 border-gold-400/30',
  green: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  red: 'bg-crimson-500/20 text-crimson-400 border-crimson-500/40',
  blue: 'bg-slate-blue/15 text-slate-blue border-slate-blue/30',
  grey: 'bg-white/5 text-parch-300 border-white/10',
  amber: 'bg-amber-warn/15 text-amber-warn border-amber-warn/30',
}
export function Badge({ tone = 'grey', children }: { tone?: keyof typeof badgeTone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-wide',
        badgeTone[tone],
      )}
    >
      {children}
    </span>
  )
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'error' | 'warning' | 'success'
  children: ReactNode
}) {
  const tones = {
    info: 'border-slate-blue/40 bg-slate-blue/10 text-parch-100',
    error: 'border-crimson-500/50 bg-crimson-500/15 text-parch-50',
    warning: 'border-amber-warn/50 bg-amber-warn/10 text-parch-50',
    success: 'border-emerald-500/40 bg-emerald-500/10 text-parch-50',
  }
  return <div className={cx('rounded-md border px-3 py-2.5 text-sm', tones[tone])}>{children}</div>
}

export function Divider() {
  return <div className="rule my-1" />
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <h2 className="font-display text-sm uppercase tracking-[0.2em] text-gold-300">{children}</h2>
      {aside}
    </div>
  )
}

export function FullScreenMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <Brand />
      <div className="rule w-40" />
      <h1 className="font-display text-xl text-parch-50">{title}</h1>
      {children && <div className="max-w-md text-sm text-parch-300">{children}</div>}
    </div>
  )
}

// ---------------------------------------------------------------- modal
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  blocking = false,
  wide = false,
  top = false,
  reserveBottom = false,
}: {
  open: boolean
  onClose?: () => void
  title?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** blocking modals cannot be dismissed; the page behind stays inert */
  blocking?: boolean
  wide?: boolean
  /** sits above blocking screens (queue, freeze, challenge), for things that must stay reachable */
  top?: boolean
  /** on phones, stops the sheet short of the floating Powers button, which stays reachable below it */
  reserveBottom?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const unlock = lockScroll()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !blocking) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      unlock()
      window.removeEventListener('keydown', onKey)
    }
  }, [open, blocking, onClose])

  if (!open) return null
  return (
    <div
      className={cx(
        'fixed inset-0 flex items-end justify-center sm:items-center',
        top ? 'z-[58]' : 'z-50',
        reserveBottom && 'pb-[5rem] sm:pb-0',
      )}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-ink-950/85 backdrop-blur-sm"
        onClick={() => !blocking && onClose?.()}
      />
      <div
        className={cx(
          'frame animate-toast-in relative flex w-full flex-col rounded-t-2xl bg-ink-850 sm:rounded-2xl',
          reserveBottom ? 'max-h-[calc(100dvh-6rem)] sm:max-h-[92vh]' : 'max-h-[92vh]',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md',
        )}
      >
        {title && (
          <div className="border-b border-gold-400/15 px-5 py-4">
            <h2 className="font-display text-lg text-gold-300">{title}</h2>
          </div>
        )}
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-gold-400/15 px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmModal({
  open,
  title,
  body,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal
      top
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm leading-relaxed text-parch-100">{body}</div>
    </Modal>
  )
}

// ---------------------------------------------------------------- toasts and sound
const moodStyle: Record<Mood, { bar: string; label: string }> = {
  info: { bar: 'bg-slate-blue', label: 'Notice' },
  happy: { bar: 'bg-gold-400', label: 'Good tidings' },
  warning: { bar: 'bg-amber-warn', label: 'Warning' },
}

function ToastCard({
  toast,
  ms,
  onDismiss,
  actions,
}: {
  toast: Toast
  ms: number
  onDismiss: () => void
  actions?: ReactNode
}) {
  const [paused, setPaused] = useState(false)
  // the parent re-renders constantly; the countdown must not restart each time
  const dismissRef = useRef(onDismiss)
  useEffect(() => {
    dismissRef.current = onDismiss
  })
  useEffect(() => {
    if (paused) return
    const t = setTimeout(() => dismissRef.current(), ms)
    return () => clearTimeout(t)
  }, [paused, ms])

  return (
    <div
      role="alert"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      className="frame animate-toast-in pointer-events-auto relative flex w-full max-w-md overflow-hidden rounded-xl bg-ink-800 shadow-2xl"
    >
      <div className={cx('w-1.5 shrink-0', moodStyle[toast.mood].bar)} />
      <div className="min-w-0 flex-1 space-y-1 p-3.5">
        <div className="text-[10px] font-medium uppercase tracking-[0.2em] text-parch-500">
          {toast.kind === 'announcement' ? 'Announcement' : moodStyle[toast.mood].label}
        </div>
        <div className="font-display text-base text-parch-50">{toast.title}</div>
        {toast.body && <div className="text-sm leading-snug text-parch-300">{toast.body}</div>}
        <div className="flex flex-wrap items-center gap-2 pt-1.5">
          {actions}
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
          <span className="ml-auto text-[10px] text-parch-600">kept in notifications</span>
        </div>
      </div>
      {/* time left before it moves into the notification centre */}
      <div
        className="absolute bottom-0 left-0 h-0.5 bg-gold-400/60"
        style={{ animation: `toast-timer ${ms}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
      />
    </div>
  )
}

/**
 * Pop-up notifications. Each fades after a few seconds (longer for ones with buttons) and stays in the
 * notification centre. Hovering or touching one holds it on screen.
 */
export function ToastStack({
  toasts,
  onDismiss,
  renderActions,
  durationMs = 8000,
  longKinds = ['announcement'],
}: {
  toasts: Toast[]
  onDismiss: (key: string) => void
  renderActions?: (t: Toast, dismiss: () => void) => ReactNode
  durationMs?: number
  /** kinds that stay up longer, such as announcements from the control room */
  longKinds?: string[]
}) {
  if (toasts.length === 0) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      {toasts.map((t) => {
        const actions = renderActions?.(t, () => onDismiss(t.key))
        return (
          <ToastCard
            key={t.key}
            toast={t}
            ms={actions || longKinds.includes(t.kind) ? durationMs * 3 : durationMs}
            onDismiss={() => onDismiss(t.key)}
            actions={actions}
          />
        )
      })}
    </div>
  )
}

/** Browsers mute audio until a tap. Shows a gentle prompt until sound is unlocked. */
export function SoundBanner() {
  const [ready, setReady] = useState(audioReady())
  useEffect(() => {
    const id = setInterval(() => setReady(audioReady()), 800)
    return () => clearInterval(id)
  }, [])
  if (ready) return null
  return (
    <button
      onClick={() => {
        unlockAudio()
        setReady(audioReady())
      }}
      className="flex w-full items-center justify-center gap-2 border-b border-gold-400/20 bg-gold-400/10 px-4 py-2 text-xs text-gold-200"
    >
      <BellIcon width={14} height={14} /> Tap to enable alert sounds
    </button>
  )
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'gold' | 'red' }) {
  return (
    <div className="space-y-0.5">
      <div className="text-[10px] uppercase tracking-[0.2em] text-parch-500">{label}</div>
      <div
        className={cx(
          'font-display text-2xl',
          tone === 'red' ? 'text-crimson-400' : 'text-gold-300',
        )}
      >
        {value}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- magic
/** A lit candle. Sized in rem so it scales on the projector. */
export function Candle({ body = 5, delay = 0, glow = true }: { body?: number; delay?: number; glow?: boolean }) {
  return (
    <div className="relative flex flex-col items-center" style={{ width: '1.3rem' }} aria-hidden="true">
      {glow && (
        <div
          className="animate-glow-breathe pointer-events-none absolute left-1/2 top-[0.5rem] -z-10 rounded-full"
          style={{
            width: '9rem',
            height: '9rem',
            animationDelay: `${delay}s`,
            background: 'radial-gradient(circle, rgba(255,196,96,0.34), rgba(255,170,60,0.1) 42%, transparent 70%)',
          }}
        />
      )}
      <div
        className="animate-flame"
        style={{
          width: '0.55rem',
          height: '1.15rem',
          animationDelay: `${delay}s`,
          borderRadius: '50% 50% 50% 50% / 65% 65% 35% 35%',
          background: 'radial-gradient(ellipse at 50% 75%, #fff7d6 0%, #ffd069 36%, #ff9a2e 72%, rgba(255,120,30,0) 100%)',
          boxShadow: '0 0 0.9rem 0.25rem rgba(255,180,70,0.55)',
        }}
      />
      <div style={{ width: '1px', height: '0.28rem', background: '#2b1d0e' }} />
      <div
        style={{
          width: '1.3rem',
          height: `${body}rem`,
          borderRadius: '0.25rem 0.25rem 0.2rem 0.2rem',
          background: 'linear-gradient(90deg, #b9a77c 0%, #efe3c0 35%, #f6ecce 55%, #b3a176 100%)',
          boxShadow: 'inset 0 0.3rem 0.4rem rgba(255,255,255,0.35)',
        }}
      />
    </div>
  )
}

/** Aged paper with ink-dark text, for clues and missions. */
export function ParchmentPanel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('parchment relative overflow-hidden rounded-sm shadow-[0_8px_26px_-10px_rgba(0,0,0,0.8)]', className)}>
      <div className="parchment-stains pointer-events-none absolute inset-0 opacity-60" />
      <div className="parchment-grain pointer-events-none absolute inset-0" />
      <div className="parchment-burn-soft pointer-events-none absolute inset-0" />
      <div className="relative">{children}</div>
    </div>
  )
}

/** The doorway every sign-in screen opens through: an arched gold frame, flanked by candles. */
export function AuthShell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="relative mx-auto flex min-h-screen max-w-4xl items-center justify-center px-5 py-10">
      <div className="pointer-events-none absolute inset-y-0 left-0 right-0 hidden items-end justify-between px-[4%] pb-[14vh] md:flex">
        <div className="flex items-end gap-7">
          <Candle body={6} delay={0.4} />
          <Candle body={3.2} delay={1.1} />
        </div>
        <div className="flex items-end gap-7">
          <Candle body={3.8} delay={0.8} />
          <Candle body={6.6} delay={0.1} />
        </div>
      </div>
      <div className="w-full max-w-md space-y-6">
        <Brand />
        <div
          className="frame relative rounded-b-xl rounded-t-[7rem] bg-ink-850/85 px-7 pb-7 pt-14 backdrop-blur"
          style={{ borderColor: 'rgba(201,162,75,0.55)', boxShadow: '0 0 70px -10px rgba(201,162,75,0.28), inset 0 0 40px rgba(201,162,75,0.05)' }}
        >
          <div className="pointer-events-none absolute inset-[6px] rounded-b-lg rounded-t-[6.6rem] border border-gold-400/20" />
          <div className="pointer-events-none absolute left-1/2 top-[1.1rem] -translate-x-1/2 text-gold-300 drop-shadow-[0_0_8px_rgba(220,192,120,0.7)]">
            <Emblem size={22} />
          </div>
          <div className="relative space-y-5">{children}</div>
        </div>
        {footer}
      </div>
    </div>
  )
}
