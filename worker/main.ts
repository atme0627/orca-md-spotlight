// Resolves the images a Markdown document references. The editor frame never learns its file's
// path, so the worker finds the file by content: it looks through the local projects and
// workspaces Orca knows for a Markdown file with the same text, then reads images relative to it.
import type { OrcaWorkerApi } from 'orca/worker'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const MD_EXT = new Set(['.md', '.markdown'])
const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif'
}
const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const SKIP_DIRS = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', 'dist', 'build', 'Library'])
const MAX_FILES_PER_ROOT = 30000
const MAX_DEPTH = 10

/** The open document, described well enough to find its file: UTF-8 size, first and last text. */
type Doc = { size: number; head: string; tail: string }

const docKey = (d: Doc) => `${d.size}:${d.head}:${d.tail}`

/** Document key -> its file path, found earlier. */
const located = new Map<string, string>()

async function localRoots(orca: OrcaWorkerApi): Promise<string[]> {
  const roots = new Set<string>()
  const call = orca.host.call as (method: string, params?: unknown) => Promise<unknown>
  try {
    const { projects } = (await call('project.list')) as {
      projects: { path: string; hostId: string | null }[]
    }
    for (const p of projects) if (!p.hostId || p.hostId === 'local') roots.add(p.path)
  } catch {}
  try {
    const { workspaces } = (await call('workspace.list')) as {
      workspaces: { path: string; hostId: string | null }[]
    }
    for (const w of workspaces) if (!w.hostId || w.hostId === 'local') roots.add(w.path)
  } catch {}
  return [...roots].filter((r) => path.isAbsolute(r))
}

async function* markdownFiles(root: string): AsyncGenerator<string> {
  let seen = 0
  const queue: [string, number][] = [[root, 0]]
  while (queue.length > 0) {
    const [dir, depth] = queue.shift()!
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      if (++seen > MAX_FILES_PER_ROOT) return
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (depth < MAX_DEPTH && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) {
          queue.push([full, depth + 1])
        }
      } else if (e.isFile() && MD_EXT.has(path.extname(e.name).toLowerCase())) {
        yield full
      }
    }
  }
}

async function matches(file: string, doc: Doc): Promise<boolean> {
  try {
    const stat = await fs.stat(file)
    if (stat.size !== doc.size) return false
    const text = (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '')
    return text.startsWith(doc.head) && text.endsWith(doc.tail)
  } catch {
    return false
  }
}

async function locate(orca: OrcaWorkerApi, doc: Doc): Promise<string | null> {
  const known = located.get(docKey(doc))
  if (known && (await matches(known, doc))) return known
  for (const root of await localRoots(orca)) {
    for await (const file of markdownFiles(root)) {
      if (await matches(file, doc)) {
        located.set(docKey(doc), file)
        return file
      }
    }
  }
  return null
}

async function readImage(mdFile: string, src: string): Promise<string | null> {
  let rel = src.split(/[?#]/)[0]
  try {
    rel = decodeURIComponent(rel)
  } catch {}
  if (rel.startsWith('file://')) rel = rel.slice('file://'.length)
  const file = path.isAbsolute(rel) ? rel : path.resolve(path.dirname(mdFile), rel)
  const mime = IMAGE_MIME[path.extname(file).toLowerCase()]
  if (!mime) return null
  try {
    const stat = await fs.stat(file)
    if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) return null
    return `data:${mime};base64,${(await fs.readFile(file)).toString('base64')}`
  } catch {
    return null
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  // Finds the document's file; answers whether it was found.
  orca.panels.handle('doc.locate', async (raw) => {
    return { found: (await locate(orca, raw as unknown as Doc)) !== null }
  })
  // One image as a data URL, relative to the document's file; null when it cannot be read.
  orca.panels.handle('image.read', async (raw) => {
    const { doc, src } = raw as unknown as { doc: Doc; src: string }
    const mdFile = await locate(orca, doc)
    return { data: mdFile ? await readImage(mdFile, src) : null }
  })
}
