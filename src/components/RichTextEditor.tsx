import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { normalizeRich, sanitizeHtml, toEditorHtml } from '../lib/richText'
import { uploadHuntImage } from '../lib/mediaUpload'
import { Notice } from './ui'

/** One toolbar button. Pressing it must not steal the text selection from the editor. */
function Tool({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="rounded px-2 py-1 text-sm text-parch-300 hover:bg-white/10 hover:text-parch-50"
    >
      {children}
    </button>
  )
}

/**
 * A small rich text editor for clues and missions: bold, italic, underline, headings, lists, quotes,
 * links and pictures (uploaded, shrunk first, and placed where the cursor is). The value is HTML,
 * cleaned on every change; text written before the editor existed opens as paragraphs.
 *
 * It edits the page directly with the browser's own editing commands, which keeps it light and
 * works on every browser the control room is likely to use.
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder = 'Write here…',
  minHeight = '10rem',
}: {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  minHeight?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const last = useRef<string | null>(null)
  const saved = useRef<Range | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // load a value that came from outside (another clue opened, edits cancelled), but never overwrite
  // what the admin is typing: whatever we last reported is already on screen
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || last.current === value) return
    el.innerHTML = toEditorHtml(value)
    last.current = value
  }, [value])

  function emit() {
    const el = ref.current
    if (!el) return
    const html = normalizeRich(el.innerHTML)
    if (html === '' && el.innerHTML !== '') el.innerHTML = '' // lets the placeholder show again
    last.current = html
    onChange(html)
  }

  function run(command: string, arg?: string) {
    ref.current?.focus()
    document.execCommand(command, false, arg)
    emit()
  }

  function block(tag: 'h2' | 'h3' | 'blockquote') {
    const current = document.queryCommandValue('formatBlock').toLowerCase().replace(/[<>]/g, '')
    run('formatBlock', current === tag ? 'p' : tag)
  }

  function link() {
    const url = window.prompt('Link address (starting with https://)')?.trim()
    if (!url) return
    if (!/^https?:\/\//i.test(url)) {
      setError('A link must start with http:// or https://.')
      return
    }
    setError(null)
    run('createLink', url)
  }

  function rememberCursor() {
    const sel = window.getSelection()
    const el = ref.current
    saved.current = el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null
  }

  async function insertImages(files: File[]) {
    const el = ref.current
    if (!el) return
    setBusy(true)
    setError(null)
    try {
      for (const file of files) {
        const url = await uploadHuntImage(file)
        el.focus()
        const sel = window.getSelection()
        if (sel) {
          sel.removeAllRanges()
          if (saved.current) sel.addRange(saved.current)
          else {
            const end = document.createRange()
            end.selectNodeContents(el)
            end.collapse(false)
            sel.addRange(end)
          }
        }
        document.execCommand('insertImage', false, url)
        // the next picture goes after this one
        rememberCursor()
        emit()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload the image.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="rounded-md border border-ink-600 bg-ink-900 focus-within:border-gold-400/60">
        <div className="flex flex-wrap items-center gap-0.5 border-b border-ink-700 px-1.5 py-1">
          <Tool title="Bold" onClick={() => run('bold')}>
            <strong>B</strong>
          </Tool>
          <Tool title="Italic" onClick={() => run('italic')}>
            <em>I</em>
          </Tool>
          <Tool title="Underline" onClick={() => run('underline')}>
            <span className="underline">U</span>
          </Tool>
          <span className="mx-1 h-4 w-px bg-ink-600" />
          <Tool title="Heading" onClick={() => block('h2')}>Heading</Tool>
          <Tool title="Subheading" onClick={() => block('h3')}>Subheading</Tool>
          <span className="mx-1 h-4 w-px bg-ink-600" />
          <Tool title="Bulleted list" onClick={() => run('insertUnorderedList')}>• List</Tool>
          <Tool title="Numbered list" onClick={() => run('insertOrderedList')}>1. List</Tool>
          <Tool title="Quote" onClick={() => block('blockquote')}>Quote</Tool>
          <span className="mx-1 h-4 w-px bg-ink-600" />
          <Tool title="Add a link" onClick={link}>Link</Tool>
          <Tool
            title="Add a picture"
            onClick={() => {
              rememberCursor()
              fileRef.current?.click()
            }}
          >
            Picture
          </Tool>
          <Tool title="Remove formatting" onClick={() => run('removeFormat')}>Clear</Tool>
          {busy && <span className="ml-auto pr-2 text-xs text-gold-300">Uploading…</span>}
        </div>
        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          data-placeholder={placeholder}
          className="rich rich-editor px-3 py-2.5 text-parch-50 outline-none"
          style={{ minHeight }}
          onFocus={() => document.execCommand('defaultParagraphSeparator', false, 'p')}
          onInput={emit}
          onBlur={emit}
          onPaste={(e) => {
            e.preventDefault()
            const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'))
            if (files.length > 0) {
              rememberCursor()
              void insertImages(files)
              return
            }
            const html = e.clipboardData.getData('text/html')
            if (html) document.execCommand('insertHTML', false, sanitizeHtml(html))
            else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
            emit()
          }}
          onDrop={(e) => {
            const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'))
            if (files.length === 0) return
            e.preventDefault()
            rememberCursor()
            void insertImages(files)
          }}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (files.length > 0) void insertImages(files)
          }}
        />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}
