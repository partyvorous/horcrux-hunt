import { useEffect, useState } from 'react'
import { RichText } from '../components/RichText'
import { RichTextEditor } from '../components/RichTextEditor'
import { isRichEmpty, normalizeRich, plainToHtml, sanitizeHtml } from '../lib/richText'

/** Dev-only: the rich text editor and a self-check of the HTML cleaner. /rich-demo (add ?checks for the checks only). */
const CASES: { name: string; input: string; expect: (out: string) => boolean }[] = [
  { name: 'script removed with its content', input: '<p>a</p><script>alert(1)</script>', expect: (o) => o === '<p>a</p>' },
  { name: 'onerror attribute stripped', input: '<img src="https://x.test/a.png" onerror="alert(1)">', expect: (o) => !/onerror/i.test(o) && o.includes('<img src="https://x.test/a.png"') },
  { name: 'javascript: link unwrapped', input: '<a href="javascript:alert(1)">hi</a>', expect: (o) => o === 'hi' },
  { name: 'javascript: image dropped', input: '<img src="javascript:alert(1)">', expect: (o) => o === '' },
  { name: 'data: image dropped', input: '<img src="data:image/svg+xml;base64,AAAA">', expect: (o) => o === '' },
  { name: 'style attribute stripped', input: '<p style="position:fixed;inset:0" class="x" id="y">t</p>', expect: (o) => o === '<p>t</p>' },
  { name: 'iframe removed', input: '<iframe src="https://evil.test"></iframe><p>ok</p>', expect: (o) => o === '<p>ok</p>' },
  { name: 'https link kept, made safe', input: '<a href="https://a.test/x?y=1&z=2" onclick="x()">go</a>', expect: (o) => o === '<a href="https://a.test/x?y=1&amp;z=2" target="_blank" rel="noopener noreferrer">go</a>' },
  { name: 'text is escaped', input: '<p>1 &lt; 2 &amp; "3"</p>', expect: (o) => o === '<p>1 &lt; 2 &amp; &quot;3&quot;</p>' },
  { name: 'editor line div becomes paragraph', input: '<div>one</div><div>two</div>', expect: (o) => o === '<p>one</p><p>two</p>' },
  { name: 'unknown tags unwrapped, text kept', input: '<font color="red"><span>hello</span></font>', expect: (o) => o === 'hello' },
  { name: 'lists and headings kept', input: '<h2>H</h2><ul><li>a</li></ul>', expect: (o) => o === '<h2>H</h2><ul><li>a</li></ul>' },
  { name: 'svg removed', input: '<svg onload="x()"><circle/></svg><p>k</p>', expect: (o) => o === '<p>k</p>' },
  { name: 'form removed', input: '<form action="https://evil.test"><input></form>z', expect: (o) => o === 'z' },
  { name: 'plain text becomes paragraphs', input: '', expect: () => plainToHtml('a\nb\n\nc') === '<p>a<br>b</p><p>c</p>' },
  { name: 'empty editor is empty', input: '', expect: () => normalizeRich('<p><br></p>') === '' && isRichEmpty('<p> </p>') },
  { name: 'an image alone is not empty', input: '', expect: () => normalizeRich('<p><img src="https://x.test/a.webp"></p>') !== '' },
]

export default function RichDemo() {
  const [html, setHtml] = useState('<p>Plain <strong>bold</strong> and <em>italic</em>.</p>')
  const results = CASES.map((c) => ({ name: c.name, ok: c.expect(sanitizeHtml(c.input)) }))
  const failed = results.filter((r) => !r.ok)

  // ?selftest drives the real editor: select all, format, paste dirty HTML, and reports what is stored
  useEffect(() => {
    if (!window.location.search.includes('selftest')) return
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>('.rich-editor')!
      el.focus()
      document.execCommand('selectAll')
      document.execCommand('bold')
      document.execCommand('insertHTML', false, '<h2>Title</h2><p onclick="x()">Body <script>alert(1)</script><b>bold</b></p><ul><li>one</li></ul>')
    }, 200)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-6">
      <p id="checks" data-failed={failed.length} className="text-sm text-parch-300">
        Cleaner checks: {results.length - failed.length} of {results.length} pass{failed.length > 0 && `. FAILED: ${failed.map((f) => f.name).join('; ')}`}
      </p>
      <pre id="stored" className="hidden">{html}</pre>
      {!window.location.search.includes('checks') && (
        <>
          <RichTextEditor value={html} onChange={setHtml} />
          <div className="parchment rounded-lg p-5">
            <RichText html={html} className="ink-text text-[1.3rem] leading-snug" />
          </div>
          <div className="rounded-lg border border-ink-600 p-4">
            <RichText html={'Old plain clue\nwith a line break.'} className="text-parch-100" />
          </div>
        </>
      )}
    </div>
  )
}
