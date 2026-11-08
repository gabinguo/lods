/**
 * The explorer's per-language file icon. VS Code gets these from Seti's glyph
 * font, which a tool that has to work offline should not ship 300kB of webfont
 * for — so this keeps the half that does the recognising, the language's own
 * colour, and writes a two-character monogram where the glyph would be.
 *
 * ponytail: monograms, not brand marks. Swap in an icon font if the shapes ever
 * matter more than the bundle.
 */

/** ext (or whole filename, for the ones that have none) → monogram, colour. */
const ICONS: Record<string, readonly [string, string]> = {
  ts: ['TS', '#3178c6'], mts: ['TS', '#3178c6'], cts: ['TS', '#3178c6'], tsx: ['TS', '#3178c6'],
  js: ['JS', '#b58900'], mjs: ['JS', '#b58900'], cjs: ['JS', '#b58900'], jsx: ['JS', '#b58900'],
  json: ['{}', '#b58900'], jsonc: ['{}', '#b58900'],
  css: ['#', '#4a90d9'], scss: ['#', '#c9538f'], sass: ['#', '#c9538f'], less: ['#', '#4a6fa5'],
  html: ['<>', '#e06c3b'], htm: ['<>', '#e06c3b'], xml: ['XM', '#7f9a3a'],
  md: ['MD', '#5a9ad4'], mdx: ['MD', '#5a9ad4'],
  py: ['PY', '#4b8bbe'], pyi: ['PY', '#4b8bbe'],
  rs: ['RS', '#d97f30'], go: ['GO', '#24a3bd'], java: ['JV', '#c0603f'],
  rb: ['RB', '#cc4b42'], php: ['PH', '#7b7fbd'], cs: ['C#', '#9b59b6'],
  c: ['C', '#5c85c7'], h: ['C', '#5c85c7'],
  cc: ['C+', '#5c85c7'], cpp: ['C+', '#5c85c7'], cxx: ['C+', '#5c85c7'], hpp: ['C+', '#5c85c7'], hh: ['C+', '#5c85c7'],
  swift: ['SW', '#ee5a3a'], kt: ['KT', '#a97bff'], kts: ['KT', '#a97bff'],
  sh: ['$', '#4f9a52'], bash: ['$', '#4f9a52'], zsh: ['$', '#4f9a52'], fish: ['$', '#4f9a52'],
  yml: ['YM', '#cd6155'], yaml: ['YM', '#cd6155'], toml: ['TM', '#9c6b4f'],
  sql: ['DB', '#d98b1f'], graphql: ['GQ', '#d1329b'], gql: ['GQ', '#d1329b'],
  vue: ['VU', '#3fa877'], svelte: ['SK', '#e8461a'],
  svg: ['SV', '#e0a02f'],
  png: ['IM', '#a074c4'], jpg: ['IM', '#a074c4'], jpeg: ['IM', '#a074c4'], gif: ['IM', '#a074c4'],
  webp: ['IM', '#a074c4'], avif: ['IM', '#a074c4'], ico: ['IM', '#a074c4'],
  dockerfile: ['DK', '#2b90d9'],
}

const PLAIN = '#8a8a8a'

/**
 * Anything the table misses still gets a monogram, from the extension itself —
 * so a repo full of `.pest` or `.proto` files reads as consistently as a
 * TypeScript one, without the table having to know every language.
 */
export function fileIcon(path: string): { label: string; color: string } {
  // A dotfile is named by its extension (".gitignore"), not extended by it.
  const base = path.slice(path.lastIndexOf('/') + 1).replace(/^\.+/, '')
  const dot = base.lastIndexOf('.')
  const key = (dot > 0 ? base.slice(dot + 1) : base).toLowerCase()
  const hit = ICONS[key]
  return hit ? { label: hit[0], color: hit[1] } : { label: key.slice(0, 2).toUpperCase() || '·', color: PLAIN }
}

/** Decorative: the file name it sits beside already says what this is. */
export function FileIcon({ path }: { path: string }) {
  const { label, color } = fileIcon(path)
  return <span className="ficon" style={{ color }} aria-hidden="true">{label}</span>
}
