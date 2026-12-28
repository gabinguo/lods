// the README's marked-up pictures: a real screenshot of lods, with red pen on top.
// they are saved as PNG because GitHub does not load fonts inside an SVG. The
// handwriting is Bradley Hand, which comes with macOS: elsewhere the pen looks different
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const RED = '#d1242f'
const HAND = "'Bradley Hand', 'Segoe Print', cursive"
const TYPED = "'Courier New', monospace"

const pen = (d, width = 2.6) => `<path d="${d}" fill="none" stroke="${RED}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
// the white edge keeps a note readable over code
const note = (x, y, text, size) => `<text x="${x}" y="${y}" font-family="${HAND}" font-size="${size}" font-weight="700" fill="${RED}" stroke="#fff" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${text}</text>`
const typed = (x, y, text, size, more = '') => `<text x="${x}" y="${y}" font-family="${TYPED}" font-size="${size}" font-weight="700" fill="#1d1d1b" ${more}>${text}</text>`

/** a sheet of green-bar printer paper */
function paper(w, h) {
  let s = `<rect width="${w}" height="${h}" fill="#fbfaf3" rx="10"/>`
  for (let y = 24; y < h - 6; y += 48) s += `<rect x="34" y="${y}" width="${w - 68}" height="24" fill="#e4f0dd"/>`
  for (let y = 18; y < h - 8; y += 24) s += `<circle cx="17" cy="${y}" r="5" fill="#c9c7ba"/><circle cx="${w - 17}" cy="${y}" r="5" fill="#c9c7ba"/>`
  return s + `<path d="M34 0V${h}M${w - 34} 0V${h}" stroke="#c9c7ba" stroke-dasharray="3 4"/>`
}

const hero = (still) => ({
  name: 'hero',
  w: 840,
  h: 632,
  body:
    paper(840, 632) +
    typed(56, 92, 'lods', 78, 'letter-spacing="-5"') +
    typed(262, 62, 'Your agent wrote 4,000 lines.', 24) +
    note(264, 102, 'Get a pen.', 38) +
    pen('M264 112C322 106 392 116 454 108', 3) +
    '<rect x="57" y="133" width="734" height="438" fill="#1d1d1b" rx="9" opacity=".12"/>' +
    `<clipPath id="k"><rect x="54" y="128" width="732" height="435" rx="8"/></clipPath><image href="${still}" x="54" y="128" width="732" height="435" clip-path="url(#k)"/>` +
    '<rect x="54" y="128" width="732" height="435" fill="none" rx="8" stroke="#8b8a80"/>' +
    pen('M58 168C56 152 132 152 134 166C136 182 62 184 59 167', 3) +
    note(142, 174, '4 to go!', 20) +
    note(570, 232, 'you catch the bug', 27) +
    pen('M640 242C650 300 630 352 584 376M597 363L583 377L602 380') +
    note(662, 452, 'your agent', 25) +
    note(662, 478, 'fixes it', 25) +
    pen('M656 456C600 452 540 448 474 444M486 437L473 444L485 452') +
    pen('M672 548C670 528 782 528 784 546C786 566 676 570 673 547', 3) +
    note(500, 602, 'next file. then done.', 26) +
    pen('M742 600C756 594 758 584 754 572'),
})

/** one corner of the screenshot: x, y and width are in its own 2560 x 1520 pixels */
const corner = (still, name, x, y, width, marks) => {
  const by = 400 / width
  return {
    name,
    w: 400,
    h: 240,
    body:
      `<clipPath id="k"><rect width="400" height="240" rx="6"/></clipPath><g clip-path="url(#k)"><image href="${still}" x="${-x * by}" y="${-y * by}" width="${2560 * by}" height="${1520 * by}"/></g>` +
      `<rect x=".5" y=".5" width="399" height="239" fill="none" rx="6" stroke="#8b8a80" stroke-opacity=".6"/>${marks}`,
  }
}

const pictures = (still) => [
  hero(still),
  corner(still, 'note-count', 0, 85, 600, pen('M12 34C8 -2 164 0 166 32C168 64 16 68 13 33', 3) + note(200, 40, 'it counts down', 25)),
  corner(still, 'note-outdated', 700, 825, 900, pen('M110 24C108 8 174 8 176 24C178 40 114 42 111 23', 3) + note(192, 30, 'code changed', 23)),
  corner(still, 'note-lookup', 680, 470, 900, pen('M146 21C146 8 186 8 188 20C190 34 150 36 147 20', 3) + note(236, 96, 'where is it used?', 22) + pen('M250 78C236 58 218 44 196 32M203 44L195 31L210 34')),
  corner(still, 'note-fixed', 700, 960, 900, note(116, 184, 'fixed, and it told me', 24) + pen('M340 176L352 192L380 154', 5)),
]

/** draws on a screenshot with the browser that took it */
export async function markUp(p, file, media) {
  const still = `data:image/png;base64,${readFileSync(file, 'base64')}`
  for (const { name, w, h, body } of pictures(still)) {
    const page = join(dirname(file), `${name}.html`)
    writeFileSync(page, `<!doctype html><meta charset="utf-8"><title>${name}</title><style>body{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false })
    // the corners outside the rounded edge stay clear on a dark page
    await p.cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
    await p.cdp('Page.navigate', { url: `file://${page}` })
    await p.until(`document.title === '${name}' && document.readyState === 'complete'`)
    await p.wait(200)
    copyFileSync(await p.shot(name), join(media, `${name}.png`))
  }
}
