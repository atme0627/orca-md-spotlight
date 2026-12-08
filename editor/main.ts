// Markdown reader with a reading spotlight: the focus line stays bright, the lines above and below
// fade over a few lines, and the rest of the page is dimmed. Renders math with KaTeX and loads
// local images through the plugin's worker.
import { marked } from './vendor/marked.esm.js'
import katex from './vendor/katex/katex.mjs'
import katexCss from './vendor/katex/katex-css.js'

// ---- Settings (changed with keys, saved in plugin storage) -----------------------------------
type Settings = {
  /** Focus position as a fraction of the viewport height (0.5 = center). */
  focus: number
  /** Number of fully bright lines. */
  bright: number
  /** Lines the fade takes above and below the bright band. */
  fade: number
  /** Dimming outside the fade (0 = none, 1 = hidden). */
  dim: number
  on: boolean
}
const DEFAULTS: Settings = { focus: 0.45, bright: 1, fade: 2.5, dim: 0.8, on: true }
let settings: Settings = { ...DEFAULTS }

const storage = orca.storage
async function loadSettings() {
  try {
    const saved = (await storage.get('settings')) as Partial<Settings> | null
    if (saved && typeof saved === 'object') settings = { ...DEFAULTS, ...saved }
  } catch {}
}
let settingsTimer = 0
function saveSettings() {
  clearTimeout(settingsTimer)
  settingsTimer = window.setTimeout(() => {
    storage.set('settings', settings as unknown as Record<string, number | boolean>).catch(() => {})
  }, 400)
}
// ----------------------------------------------------------------------------------------------

const CSS = `
@property --band-top { syntax: '<length>'; inherits: true; initial-value: 0px; }
@property --band-h { syntax: '<length>'; inherits: true; initial-value: 0px; }
:root { color-scheme: light dark; }
html, body { margin: 0; background: var(--orca-background); color: var(--orca-foreground); }
body {
  font: 16px/1.85 -apple-system, BlinkMacSystemFont, 'Hiragino Sans', 'Noto Sans JP', sans-serif;
  -webkit-font-smoothing: antialiased;
}
main {
  max-width: 44em;
  margin: 0 auto;
  padding: 50vh 32px 60vh;
  overflow-wrap: anywhere;
}
h1, h2, h3, h4 { line-height: 1.4; margin: 1.6em 0 0.6em; }
h1 { font-size: 1.8em; } h2 { font-size: 1.45em; } h3 { font-size: 1.2em; }
p, ul, ol, pre, table, blockquote { margin: 0 0 1em; }
a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
code { font: 0.88em ui-monospace, SFMono-Regular, Menlo, monospace; }
:not(pre) > code { padding: 0.1em 0.35em; border-radius: 4px;
  background: color-mix(in srgb, var(--orca-foreground) 9%, transparent); }
pre { padding: 12px 14px; border-radius: 6px; overflow-x: auto; line-height: 1.6;
  background: color-mix(in srgb, var(--orca-foreground) 6%, transparent); }
blockquote { margin-left: 0; padding-left: 1em;
  border-left: 3px solid color-mix(in srgb, var(--orca-foreground) 30%, transparent); }
table { border-collapse: collapse; }
th, td { padding: 4px 10px;
  border: 1px solid color-mix(in srgb, var(--orca-foreground) 20%, transparent); }
img { max-width: 100%; display: block; margin: 0.5em auto; }
img[data-pending] { min-height: 3em; background: color-mix(in srgb, var(--orca-foreground) 5%, transparent); }
hr { border: 0; border-top: 1px solid color-mix(in srgb, var(--orca-foreground) 20%, transparent); }
.katex { font-size: 1.08em; }
.katex-display { margin: 0.8em 0; overflow-x: auto; overflow-y: hidden; padding: 0.2em 0; }
.math-error { color: #e5534b; font-family: ui-monospace, monospace; }

#spot {
  --fade: 60px;
  --dim-c: color-mix(in srgb, var(--orca-background) var(--dim-pct, 80%), transparent);
  position: fixed; inset: 0; pointer-events: none; z-index: 10;
  transition: --band-top 90ms ease-out, --band-h 90ms ease-out, opacity 150ms;
  background: linear-gradient(to bottom,
    var(--dim-c) 0,
    var(--dim-c) calc(var(--band-top) - var(--fade)),
    transparent var(--band-top),
    transparent calc(var(--band-top) + var(--band-h)),
    var(--dim-c) calc(var(--band-top) + var(--band-h) + var(--fade)),
    var(--dim-c) 100%);
}
#spot.off { opacity: 0; }
#hud {
  position: fixed; right: 12px; bottom: 10px; z-index: 11; pointer-events: none;
  font: 11px/1.6 ui-monospace, monospace; white-space: pre; text-align: right;
  padding: 6px 10px; border-radius: 6px; opacity: 0; transition: opacity 500ms;
  background: color-mix(in srgb, var(--orca-background) 85%, transparent);
  border: 1px solid color-mix(in srgb, var(--orca-foreground) 15%, transparent);
}
#hud.show { opacity: 0.9; transition: opacity 120ms; }
`

for (const css of [katexCss, CSS]) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
}

const content = document.createElement('main')
const spot = document.createElement('div')
spot.id = 'spot'
const hud = document.createElement('div')
hud.id = 'hud'
document.body.append(content, spot, hud)

// ---- Strings (English, or Japanese when Orca's UI language is Japanese) --------------------
const STRINGS = {
  en: {
    help:
      'j/↓ next line   k/↑ previous line\n' +
      '[ ] band width   , . fade\n' +
      '- = dimming      ; \' position\n' +
      'f spotlight on/off   ? this help',
    bright: (n: number) => `Band width: ${n} line${n === 1 ? '' : 's'}`,
    fade: (n: number) => `Fade: ${n} lines`,
    dim: (pct: number) => `Dimming: ${pct}%`,
    focus: (pct: number) => `Position: ${pct}% from top`,
    on: 'Spotlight on',
    off: 'Spotlight off',
    noSource: 'Image source file not found (is this file outside your Orca projects?)',
    badImage: (src: string) => `Cannot load image: ${src}`
  },
  ja: {
    help:
      'j/↓ 次の行   k/↑ 前の行\n' +
      '[ ] 光る幅   , . グラデーション\n' +
      '- = 暗さ     ; \' 位置\n' +
      'f スポット切替   ? このヘルプ',
    bright: (n: number) => `光る幅: ${n} 行`,
    fade: (n: number) => `グラデーション: ${n} 行`,
    dim: (pct: number) => `暗さ: ${pct}%`,
    focus: (pct: number) => `位置: 上から ${pct}%`,
    on: 'スポットライト ON',
    off: 'スポットライト OFF',
    noSource: '画像の元ファイルが見つかりません（Orca のプロジェクト外の md？）',
    badImage: (src: string) => `読み込めない画像: ${src}`
  }
}
const t = (orca.locale ?? '').toLowerCase().startsWith('ja') ? STRINGS.ja : STRINGS.en
const HELP = t.help

let hudTimer = 0
function flash(text: string, ms = 1600) {
  hud.textContent = text
  hud.classList.add('show')
  clearTimeout(hudTimer)
  hudTimer = window.setTimeout(() => hud.classList.remove('show'), ms)
}

// ---- Math ------------------------------------------------------------------------------------
function tex(src: string, displayMode: boolean): string {
  try {
    return katex.renderToString(src, { displayMode, throwOnError: false, output: 'html' })
  } catch {
    const esc = src.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
    return `<code class="math-error">${esc}</code>`
  }
}

marked.use({
  extensions: [
    {
      name: 'blockMath',
      level: 'block',
      start: (src: string) => {
        const i = src.search(/(^|\n)[ \t]*\$\$/)
        return i < 0 ? undefined : i
      },
      tokenizer(src: string) {
        const m = /^[ \t]*\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/.exec(src)
        if (m) return { type: 'blockMath', raw: m[0], text: m[1].trim() }
      },
      renderer: (t) => tex(String(t.text), true)
    },
    {
      name: 'inlineMath',
      level: 'inline',
      start: (src: string) => {
        const i = src.indexOf('$')
        return i < 0 ? undefined : i
      },
      tokenizer(src: string) {
        const display = /^\$\$((?:\\.|[^$])+?)\$\$/.exec(src)
        if (display) return { type: 'inlineMath', raw: display[0], text: display[1], display: true }
        const m = /^\$(?!\s)((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/.exec(src)
        if (m) return { type: 'inlineMath', raw: m[0], text: m[1], display: false }
      },
      renderer: (t) => tex(String(t.text), Boolean(t.display))
    }
  ]
})

// ---- Line geometry -------------------------------------------------------------------------
type Line = { top: number; height: number }

const focusY = () => window.innerHeight * settings.focus

function baseLineHeight(): number {
  const lh = parseFloat(getComputedStyle(content).lineHeight)
  return Number.isFinite(lh) ? lh : 28
}

/** Images and display math each count as one line. */
function blockLineAt(x: number, y: number): Line | null {
  const el = document.elementFromPoint(x, y)
  const block = el?.closest('img, .katex-display')
  if (!block || !content.contains(block)) return null
  const r = block.getBoundingClientRect()
  return { top: r.top, height: r.height }
}

/** The text line box under viewport y, or null when y falls in a gap between lines. */
function lineAtY(y: number): Line | null {
  const rect = content.getBoundingClientRect()
  let mathFallback: Line | null = null
  for (const fx of [0.5, 0.15, 0.85, 0.3, 0.7]) {
    const x = rect.left + rect.width * fx
    const block = blockLineAt(x, y)
    if (block) return block
    const range = document.caretRangeFromPoint(x, y)
    if (!range || !content.contains(range.startContainer)) continue
    let r = range.getBoundingClientRect()
    if (r.height === 0 && range.startContainer.nodeType === Node.TEXT_NODE) {
      const node = range.startContainer as Text
      const i = Math.min(range.startOffset, Math.max(0, node.length - 1))
      if (node.length > 0) {
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const rects = [...range.getClientRects()]
        r = rects.find((c) => c.top <= y && y <= c.bottom) ?? rects[0] ?? r
      }
    }
    if (!(r.height > 0 && r.top - 2 <= y && y <= r.bottom + 2)) continue
    // Inside inline math the caret box is a sub/superscript, not the line: prefer plain text.
    const math = range.startContainer.parentElement?.closest('.katex')
    if (math) {
      const mr = math.getBoundingClientRect()
      mathFallback ??= { top: Math.min(mr.top, r.top), height: Math.max(mr.bottom, r.bottom) - Math.min(mr.top, r.top) }
      continue
    }
    return { top: r.top, height: r.height }
  }
  return mathFallback
}

/** The line nearest to viewport y, searching outward up to `reach` px. */
function nearestLine(y: number, reach = 120): Line | null {
  for (let d = 0; d <= reach; d += 3) {
    const below = lineAtY(y + d)
    if (below) return below
    if (d > 0) {
      const above = lineAtY(y - d)
      if (above) return above
    }
  }
  return null
}

/** The first line strictly after (dir 1) or before (dir -1) `from`. */
function adjacentLine(from: Line, dir: 1 | -1): Line | null {
  const start = dir === 1 ? from.top + from.height + 1 : from.top - 1
  for (let d = 0; d <= window.innerHeight * 0.6; d += 2) {
    const line = lineAtY(start + dir * d)
    if (!line) continue
    if (dir === 1 && line.top >= from.top + from.height * 0.5) return line
    if (dir === -1 && line.top + line.height <= from.top + from.height * 0.5) return line
  }
  return null
}

// ---- Spotlight -------------------------------------------------------------------------------
let current: Line | null = null

function paintBand() {
  const lh = baseLineHeight()
  let top: number
  let bottom: number
  if (current) {
    top = current.top
    bottom = current.top + current.height
    // Extra bright lines go below first, then above, keeping the focus line in the middle.
    let up: Line = current
    let down: Line = current
    for (let i = 1; i < settings.bright; i++) {
      const next = i % 2 === 1 ? adjacentLine(down, 1) : adjacentLine(up, -1)
      if (!next) continue
      if (next.top >= down.top) {
        down = next
        bottom = next.top + next.height
      } else {
        up = next
        top = next.top
      }
    }
  } else {
    const h = lh * settings.bright
    top = focusY() - h / 2
    bottom = top + h
  }
  spot.style.setProperty('--band-top', `${top - 2}px`)
  spot.style.setProperty('--band-h', `${bottom - top + 4}px`)
  spot.style.setProperty('--fade', `${lh * settings.fade}px`)
  spot.style.setProperty('--dim-pct', `${Math.round(settings.dim * 100)}%`)
  spot.classList.toggle('off', !settings.on)
}

function update() {
  current = nearestLine(focusY())
  paintBand()
}

let frame = 0
function scheduleUpdate() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    update()
  })
}
window.addEventListener('resize', scheduleUpdate)

// ---- Reading position (kept across tab switches) -------------------------------------------
/** Where the reader is: a top-level block and how far down it the focus line sits. */
type Anchor = { block: number; frac: number }

function readAnchor(): Anchor | null {
  const y = focusY()
  const blocks = content.children
  for (let i = 0; i < blocks.length; i++) {
    const r = blocks[i].getBoundingClientRect()
    if (r.bottom >= y) {
      return { block: i, frac: r.height > 0 ? Math.max(0, (y - r.top) / r.height) : 0 }
    }
  }
  return blocks.length ? { block: blocks.length - 1, frac: 1 } : null
}

function applyAnchor(a: Anchor) {
  const el = content.children[Math.min(a.block, content.children.length - 1)]
  if (!el) return
  const r = el.getBoundingClientRect()
  window.scrollTo({ top: window.scrollY + r.top + r.height * a.frac - focusY() })
}

let docId = ''
let restoring = false
let posTimer = 0
function savePosition() {
  if (!docId || restoring) return
  clearTimeout(posTimer)
  posTimer = window.setTimeout(() => {
    const a = readAnchor()
    if (a) storage.set(`pos:${docId}`, { ...a, at: Date.now() }).catch(() => {})
  }, 300)
}

window.addEventListener('scroll', () => {
  scheduleUpdate()
  savePosition()
}, { passive: true })

/** FNV-1a over the opening text: names a document across tab switches and small edits below. */
function idOf(text: string): string {
  let h = 0x811c9dc5
  const s = text.slice(0, 600)
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/** Runs a layout change without moving what the reader is looking at. */
function keepingPlace(change: () => void) {
  const a = readAnchor()
  change()
  if (a) applyAnchor(a)
}

// ---- Keyboard --------------------------------------------------------------------------------
let target: { docTop: number; height: number } | null = null
window.addEventListener('scrollend', () => {
  target = null
})

function step(dir: 1 | -1) {
  const from: Line | null = target
    ? { top: target.docTop - window.scrollY, height: target.height }
    : (current ?? nearestLine(focusY()))
  if (!from) return
  const next = adjacentLine(from, dir)
  if (!next) {
    window.scrollBy({ top: dir * baseLineHeight(), behavior: 'smooth' })
    return
  }
  target = { docTop: next.top + window.scrollY, height: next.height }
  const delta = next.top + next.height / 2 - focusY()
  window.scrollTo({ top: window.scrollY + delta, behavior: 'smooth' })
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number) => Math.round(v * 100) / 100

function change(patch: Partial<Settings>, label: string) {
  keepingPlace(() => {
    settings = { ...settings, ...patch }
    paintBand()
  })
  update()
  saveSettings()
  flash(label)
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const s = settings
  switch (e.key) {
    case 'j':
    case 'ArrowDown':
      step(1)
      break
    case 'k':
    case 'ArrowUp':
      step(-1)
      break
    case ']': {
      const bright = clamp(s.bright + 1, 1, 9)
      change({ bright }, t.bright(bright))
      break
    }
    case '[': {
      const bright = clamp(s.bright - 1, 1, 9)
      change({ bright }, t.bright(bright))
      break
    }
    case '.': {
      const fade = clamp(round(s.fade + 0.5), 0, 8)
      change({ fade }, t.fade(fade))
      break
    }
    case ',': {
      const fade = clamp(round(s.fade - 0.5), 0, 8)
      change({ fade }, t.fade(fade))
      break
    }
    case '=':
    case '+': {
      const dim = clamp(round(s.dim + 0.05), 0.1, 0.97)
      change({ dim }, t.dim(Math.round(dim * 100)))
      break
    }
    case '-': {
      const dim = clamp(round(s.dim - 0.05), 0.1, 0.97)
      change({ dim }, t.dim(Math.round(dim * 100)))
      break
    }
    case "'": {
      const focus = clamp(round(s.focus + 0.05), 0.2, 0.8)
      change({ focus }, t.focus(Math.round(focus * 100)))
      break
    }
    case ';': {
      const focus = clamp(round(s.focus - 0.05), 0.2, 0.8)
      change({ focus }, t.focus(Math.round(focus * 100)))
      break
    }
    case 'f':
      change({ on: !s.on }, s.on ? t.off : t.on)
      break
    case '?':
      flash(HELP, 5000)
      break
    default:
      return
  }
  e.preventDefault()
})

// Links: in-page anchors scroll; web links open in the browser.
content.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a')
  if (!a) return
  const href = a.getAttribute('href') ?? ''
  e.preventDefault()
  if (href.startsWith('#')) {
    const el = document.getElementById(decodeURIComponent(href.slice(1)))
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - focusY() })
  } else if (/^https?:/i.test(href)) {
    void orca.shell?.openExternal(href)
  }
})

// ---- Images ----------------------------------------------------------------------------------
type DocRef = { size: number; head: string; tail: string }
const imageCache = new Map<string, string | null>()
let renderSeq = 0

async function loadImages(text: string, seq: number) {
  const imgs = [...content.querySelectorAll<HTMLImageElement>('img[data-src]')]
  if (imgs.length === 0) return
  const doc: DocRef = {
    size: new TextEncoder().encode(text).length,
    head: text.slice(0, 300),
    tail: text.slice(-300)
  }
  const bridge = orca.plugin
  try {
    const { found } = (await bridge.request('doc.locate', doc)) as { found: boolean }
    if (!found) {
      for (const img of imgs) img.title = t.noSource
      return
    }
  } catch {
    return
  }
  for (const img of imgs) {
    if (seq !== renderSeq) return
    const src = img.dataset.src!
    let data = imageCache.get(src)
    if (data === undefined) {
      try {
        data = ((await bridge.request('image.read', { doc, src })) as { data: string | null }).data
      } catch {
        data = null
      }
      imageCache.set(src, data)
    }
    if (seq !== renderSeq) return
    if (!data) {
      img.title = t.badImage(src)
      continue
    }
    await new Promise<void>((resolve) => {
      img.onload = img.onerror = () => resolve()
      keepingPlace(() => {
        img.src = data!
        img.removeAttribute('data-pending')
      })
    })
    update()
  }
}

// ---- Render ----------------------------------------------------------------------------------
function slug(text: string): string {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-')
}

let firstRender = true

async function render(text: string) {
  const seq = ++renderSeq
  const keep = firstRender ? null : readAnchor()
  content.innerHTML = marked.parse(text, { gfm: true, async: false }) as string
  for (const h of content.querySelectorAll('h1,h2,h3,h4,h5,h6')) h.id ||= slug(h.textContent ?? '')
  for (const img of content.querySelectorAll<HTMLImageElement>('img')) {
    const src = img.getAttribute('src') ?? ''
    if (src && !/^(https?:|data:|blob:)/i.test(src)) {
      img.dataset.src = src
      img.dataset.pending = ''
      img.removeAttribute('src')
    }
  }

  if (firstRender) {
    firstRender = false
    update()
    docId = idOf(text)
    let saved: Anchor | null = null
    try {
      saved = (await storage.get(`pos:${docId}`)) as Anchor | null
    } catch {}
    if (saved && typeof saved.block === 'number') {
      restoring = true
      applyAnchor(saved)
      update()
      // Images above the anchor change heights as they load; hold the place until they finish.
      await loadImages(text, seq)
      applyAnchor(saved)
      restoring = false
      update()
      return
    }
  } else if (keep) {
    applyAnchor(keep)
  }
  update()
  void loadImages(text, seq)
}

// ---- Start -----------------------------------------------------------------------------------
const api = orca.document
if (!api) throw new Error('this file runs as a custom editor')
await loadSettings()
paintBand()
flash(HELP, 3500)
api.onDidChange((doc) => {
  if (doc.content.kind === 'text') void render(doc.content.text)
})
