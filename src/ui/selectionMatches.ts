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

type Composable =Selection & { getComposedRanges?: (o: { shadowRoots: ShadowRoot[] }) => StaticRange[] }

/** The selected text and the file it was made in, when the selection is in code. */
function selectionInDiff(): { text: string; root: ShadowRoot } | null {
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
  return { text: range.toString(), root }
}

/** Ranges for every occurrence of `text` in one file's code lines. */
export function findMatches(root: ParentNode, text: string): Range[] {
  return [...root.querySelectorAll<HTMLElement>('[data-line]')].flatMap((row) => rangesIn(row, text))
}

/** Ranges for every occurrence of `text` in one code row. */
export function rangesIn(row: HTMLElement, text: string, ignoreCase = false): Range[] {
  const out: Range[] = []
  // a match can span several token spans, so search the joined line text
  const nodes: Text[] = []
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  if (!nodes.length || !text) return out
  const raw = nodes.map((n) => n.data).join('')
  const line = ignoreCase ? raw.toLowerCase() : raw
  const needle = ignoreCase ? text.toLowerCase() : text
  const at = (offset: number): [Text, number] => {
    for (const n of nodes) {
      if (offset <= n.data.length) return [n, offset]
      offset -= n.data.length
    }
    return [nodes[nodes.length - 1], nodes[nodes.length - 1].data.length]
  }
  for (let i = line.indexOf(needle); i !== -1; i = line.indexOf(needle, i + needle.length)) {
    const r = document.createRange()
    r.setStart(...at(i))
    r.setEnd(...at(i + needle.length))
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

/** Keep the match highlight in step with the selection; returns the uninstaller. */
export function installSelectionMatches(): () => void {
  if (typeof CSS === 'undefined' || !('highlights' in CSS)) return () => {}
  let timer = 0
  // debounced: a drag fires this on every pointer move, and each run scans the whole file
  const update = () => {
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
