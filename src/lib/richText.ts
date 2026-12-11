/**
 * Clues and missions are written in a small rich text editor and stored as HTML. Everything that
 * reaches a screen goes through sanitizeHtml first, so only a short list of harmless tags and
 * attributes ever renders, whatever was pasted or stored. Text written before the editor existed is
 * plain, and still shows as plain text.
 */
const ALLOWED = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'H2', 'H3', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'A', 'IMG', 'HR'])
// these are removed together with everything inside them
const DROPPED = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'MATH',
  'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'VIDEO', 'AUDIO', 'CANVAS', 'HEAD', 'TITLE',
])
const BLOCKS = new Set(['P', 'H2', 'H3', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'DIV', 'HR'])

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Only web addresses (and mail links, for links) are allowed through. */
function safeUrl(raw: string | null, allowMail: boolean): string | null {
  const u = (raw ?? '').trim()
  if (/^https?:\/\//i.test(u) || (allowMail && /^mailto:/i.test(u))) return u
  return null
}

function walk(node: Node, out: string[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    out.push(escapeHtml(node.textContent ?? ''))
    return
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return
  const el = node as Element
  const tag = el.tagName
  if (DROPPED.has(tag)) return
  const children = () => el.childNodes.forEach((c) => walk(c, out))

  if (tag === 'DIV') {
    // an editor line: a paragraph, unless it already wraps block content
    const wraps = Array.from(el.children).some((c) => BLOCKS.has(c.tagName))
    if (wraps) children()
    else {
      out.push('<p>')
      children()
      out.push('</p>')
    }
    return
  }
  if (!ALLOWED.has(tag)) {
    children()
    return
  }
  const name = tag.toLowerCase()
  if (tag === 'BR' || tag === 'HR') {
    out.push(`<${name}>`)
    return
  }
  if (tag === 'IMG') {
    const src = safeUrl(el.getAttribute('src'), false)
    if (src) out.push(`<img src="${escapeHtml(src)}" alt="${escapeHtml(el.getAttribute('alt') ?? '')}" loading="lazy">`)
    return
  }
  if (tag === 'A') {
    const href = safeUrl(el.getAttribute('href'), true)
    if (!href) {
      children()
      return
    }
    out.push(`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`)
    children()
    out.push('</a>')
    return
  }
  out.push(`<${name}>`)
  children()
  out.push(`</${name}>`)
}

/** Parses in an inert document (nothing loads, nothing runs) and rebuilds the HTML from the safe parts. */
export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const out: string[] = []
  doc.body.childNodes.forEach((c) => walk(c, out))
  return out.join('')
}

/** Has any tag we use; otherwise it is plain text from before the editor. */
export const isRichHtml = (s: string) => /<\/?(p|br|h2|h3|ul|ol|li|strong|b|em|i|u|s|img|a|blockquote|hr|div)\b/i.test(s)

/** Plain text as editor HTML: blank lines separate paragraphs, single line breaks stay. */
export function plainToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .filter((p) => p.trim() !== '')
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

/** What the editor shows for a stored value. */
export const toEditorHtml = (stored: string) => (isRichHtml(stored) ? sanitizeHtml(stored) : plainToHtml(stored))

/** No text and no picture left. */
export function isRichEmpty(html: string): boolean {
  if (/<img\b/i.test(html)) return false
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() === ''
}

/** What gets stored: cleaned, and an empty editor becomes an empty string. */
export function normalizeRich(html: string): string {
  const clean = sanitizeHtml(html)
  return isRichEmpty(clean) ? '' : clean
}
