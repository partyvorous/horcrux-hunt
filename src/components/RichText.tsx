import { useMemo } from 'react'
import { isRichHtml, sanitizeHtml } from '../lib/richText'
import { cx } from './ui'

/**
 * Shows a clue or mission written in the rich text editor. Plain text from before the editor keeps
 * its line breaks. Colours follow the surrounding text, so it suits both parchment and dark panels.
 */
export function RichText({ html, className }: { html: string | null | undefined; className?: string }) {
  const value = html ?? ''
  const safe = useMemo(() => (isRichHtml(value) ? sanitizeHtml(value) : null), [value])
  if (value.trim() === '') return null
  if (safe === null) return <p className={cx('whitespace-pre-line', className)}>{value}</p>
  return <div className={cx('rich', className)} dangerouslySetInnerHTML={{ __html: safe }} />
}
