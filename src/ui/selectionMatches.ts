import type { AskContext } from '../types'
import { lineOf } from './diffDom'

/**
 * Selecting text in a file marks every other place the same text appears in
 * that file, the way an editor does. Painted with the CSS Custom Highlight
 * API, so the renderer's DOM is never touched; the matching `::highlight`
 * rule lives in the diff's own stylesheet, since the code sits in a shadow root.
 */
export const MATCH_HIGHLIGHT = 'lods-selection-match'

// not in this TypeScript's DOM lib yet
declare const Highlight: new (...ranges: Range[]) => object
const highlights = () => (CSS as unknown as { highlights: Map<string, object> }).highlights

type Composable = Selection & { getComposedRanges?: (o: { shadowRoots: ShadowRoot[] }) => StaticRange[] }

/** The selected text and the file it was made in, when the selection is in code. */
function selectionInDiff(): { text: string; root: ShadowRoot; range: Range } | null {
  const sel = document.getSelection() as Composable | null
  // not sel.isCollapsed: a mouse selection inside a shadow root reads as collapsed at document level
  if (!sel || !sel.rangeCount || !sel.getComposedRanges) return null
  const roots = [...document.querySelectorAll('diffs-container')].map((c) => c.shadowRoot).filter((r): r is ShadowRoot => !!r)
  const [sr] = sel.getComposedRanges({ shadowRoots: roots })
  const root = sr?.startContainer.getRootNode()
  if (!sr || sr.collapsed || !(root instanceof ShadowRoot) || root !== sr.endContainer.getRootNode()) return null
  const range = document.createRange()
  range.setStart(sr.startContainer, sr.startOffset)
  range.setEnd(sr.endContainer, sr.endOffset)
  return { text: range.toString(), root, range }
}

const rowsIn = (range: Range, root: ShadowRoot) => [...root.querySelectorAll<HTMLElement>('[data-line]')].filter((row) => range.intersectsNode(row))

/**
 * The selected code with its line breaks. Every line is a row element of its
 * own, so the range's own text runs them all together; reading rows also
 * leaves out line numbers and the bars between hunks.
 */
function codeIn(range: Range, root: ShadowRoot): string {
  const rows = rowsIn(range, root)
  if (!rows.length) return range.toString()
  return rows.map((row) => textIn(range, row)).join('\n')
}

/** what a selection takes of a row: the first and last are often selected only in part */
function textIn(range: Range, row: HTMLElement): string {
  const part = document.createRange()
  part.selectNodeContents(row)
  if (row.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset)
  if (row.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset)
  return part.toString().replace(/\n$/, '')
}

/** The code selected in a file of the diff, and where it sits: what a question is about. */
export function selectedCode(): AskContext | null {
  const hit = selectionInDiff()
  if (!hit?.text.trim()) return null
  // the reference panel draws code the same way, but it is not a file of the review
  const card = (hit.root.host as HTMLElement).closest<HTMLElement>('.file')
  if (!card) return null
  const path = card.id.replace(/^file-/, '')
  const code = codeIn(hit.range, hit.root)
  let rows = rowsIn(hit.range, hit.root)
  // three clicks select a line up to the very start of the next one, which is not part of it
  if (rows.length > 1 && !textIn(hit.range, rows.at(-1)!)) rows = rows.slice(0, -1)
  if (rows.length > 1 && !textIn(hit.range, rows[0])) rows = rows.slice(1)
  const to = rows.at(-1)
  if (!to) return { path, code }
  const removed = (row: HTMLElement) => !!row.dataset.lineType?.includes('deletion')
  const old = !!to.closest('[data-deletions]') || removed(to)
  // one column prints both sides, each under its own numbers: keep to the side it ends on
  const lines = rows.filter((row) => row.closest('[data-deletions]') || removed(row) === old).map(lineOf)
  return { path, side: old ? 'deletions' : 'additions', startLine: Math.min(...lines) || undefined, line: Math.max(...lines) || undefined, code }
}

/** Ranges for every occurrence of `text` in one file's code lines. */
export function findMatches(root: ParentNode, text: string): Range[] {
  return [...root.querySelectorAll<HTMLElement>('[data-line]')].flatMap((row) => rangesIn(row, text))
}

function textNodes(row: Element): Text[] {
  const nodes: Text[] = []
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  return nodes
}

/** the text node of a row, and the place in it, that a character offset into the row falls on */
function textAt(nodes: Text[], offset: number): [Text, number] {
  for (const n of nodes) {
    if (offset <= n.data.length) return [n, offset]
    offset -= n.data.length
  }
  return [nodes[nodes.length - 1], nodes[nodes.length - 1].data.length]
}

/** Ranges for every occurrence of `text` in one code row. */
export function rangesIn(row: HTMLElement, text: string, ignoreCase = false): Range[] {
  const out: Range[] = []
  // a match can span several token spans, so search the joined line text
  const nodes = textNodes(row)
  if (!nodes.length || !text) return out
  const raw = nodes.map((n) => n.data).join('')
  const line = ignoreCase ? raw.toLowerCase() : raw
  const needle = ignoreCase ? text.toLowerCase() : text
  for (let i = line.indexOf(needle); i !== -1; i = line.indexOf(needle, i + needle.length)) {
    const r = document.createRange()
    r.setStart(...textAt(nodes, i))
    r.setEnd(...textAt(nodes, i + needle.length))
    out.push(r)
  }
  return out
}

/** The text being matched and the card of the file it was selected in, for the overview ruler. */
export let currentMatch: { text: string; path: string } | null = null
/** fired on `document` whenever `currentMatch` changes */
export const MATCH_EVENT = 'lods-selection-match'

function publish(next: typeof currentMatch) {
  if (next?.text === currentMatch?.text && next?.path === currentMatch?.path) return
  currentMatch = next
  document.dispatchEvent(new Event(MATCH_EVENT))
}

/** one end of the selection, named by its row so it can be found again in new rows */
interface Spot { column: number; row: string; offset: number }
let held: { root: ShadowRoot; node: Node; from: Spot; to: Spot } | null = null

const codeRow = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest<HTMLElement>('[data-line]')

function spotOf(root: ShadowRoot, node: Node, offset: number): Spot | null {
  const row = codeRow(node)
  const column = row?.closest('[data-code]')
  if (!row?.dataset.lineIndex || !column) return null
  const before = document.createRange()
  before.setStart(row, 0)
  before.setEnd(node, offset)
  return { column: [...root.querySelectorAll('[data-code]')].indexOf(column), row: row.dataset.lineIndex, offset: before.toString().length }
}

function placeOf(root: ShadowRoot, s: Spot): [Text, number] | null {
  const row = root.querySelectorAll('[data-code]')[s.column]?.querySelector(`[data-line][data-line-index="${s.row}"]`)
  const nodes = row ? textNodes(row) : []
  return nodes.length ? textAt(nodes, s.offset) : null
}

/** fired on `document` when a file's rows have been drawn, or drawn again */
export const PAINTED_EVENT = 'lods-painted'

/**
 * Colours arrive after the rows, and come as new rows: a selection made in the
 * old ones goes with them, so put it back on the same characters.
 */
export function rowsPainted(host: HTMLElement) {
  if (held && held.root === host.shadowRoot && !held.node.isConnected) {
    const from = placeOf(held.root, held.from)
    const to = placeOf(held.root, held.to)
    if (from && to) document.getSelection()?.setBaseAndExtent(...from, ...to)
  }
  document.dispatchEvent(new Event(PAINTED_EVENT))
}

/** Keep the match highlight in step with the selection; returns the uninstaller. */
export function installSelectionMatches(): () => void {
  if (typeof CSS === 'undefined' || !('highlights' in CSS)) return () => {}
  let timer = 0
  // debounced: a drag fires this on every pointer move, and each run scans the whole file
  const update = () => {
    const sel = selectionInDiff()
    const from = sel && spotOf(sel.root, sel.range.startContainer, sel.range.startOffset)
    const to = sel && spotOf(sel.root, sel.range.endContainer, sel.range.endOffset)
    held = sel && from && to ? { root: sel.root, node: sel.range.startContainer, from, to } : null
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      const hit = selectionInDiff()
      // like an editor: one line, not blank, at least two characters
      if (!hit || hit.text.includes('\n') || hit.text.trim().length < 2) {
        publish(null)
        return highlights().delete(MATCH_HIGHLIGHT)
      }
      highlights().set(MATCH_HIGHLIGHT, new Highlight(...findMatches(hit.root, hit.text)))
      const card = (hit.root.host as HTMLElement).closest<HTMLElement>('.file')
      publish(card ? { text: hit.text, path: card.id.replace(/^file-/, '') } : null)
    }, 50)
  }
  document.addEventListener('selectionchange', update)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('selectionchange', update)
    highlights().delete(MATCH_HIGHLIGHT)
    publish(null)
  }
}
