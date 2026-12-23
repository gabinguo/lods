import { Fragment } from 'react'
import { Overlay } from './Overlay'
import { IconButton } from './ui'
import { Icon } from '../icons'
import { Logo } from './Logo'

interface Group {
  title: string
  /** keys, then what they do; "|" separates two ways to press it, a space a key from a pointer word */
  rows: [string, string][]
}

// grouped by task, in two columns of about the same height
const COLUMNS: Group[][] = [
  [
    {
      title: 'Move',
      rows: [
        ['j|k', 'Next or previous file'],
        ['n|p', 'Next or previous change, across files'],
        ['↓|↑', 'Next or previous line'],
        ['⇧↓|⇧↑', 'Pick several lines'],
        ['Space|⇧Space', 'Page down or up'],
        [']|[', 'Next or previous comment'],
        ['u', 'Next file not viewed'],
        ['⌫', 'Back to where you jumped from'],
        ['⌘P', 'Go to file'],
        ['⌘⇧P|F1', 'Command palette'],
      ],
    },
    {
      title: 'Comment',
      rows: [
        ['c', 'Comment on the change, or the lines picked'],
        ['r', 'Reply to the current comment'],
        ['e', 'Edit the current comment'],
        ['⇧R', 'Resolve or reopen it'],
        ['⇧↵|⌘↵', 'Post'],
        ['Esc', 'Cancel'],
        ['i', 'Ask Claude about the change or selection'],
      ],
    },
    {
      title: 'Code intelligence',
      rows: [
        ['⌘ click', 'Go to definition, or its references'],
        ['⌥ click', 'Find references'],
        ['right-click', 'Definition, references, comment, copy location'],
        ['hover', 'Type info'],
        ['⌫|Esc', 'Back or close the Reference panel'],
      ],
    },
  ],
  [
    {
      title: 'Review',
      rows: [
        ['v', 'Mark the file viewed, open the next'],
        ['z|⌘Z', 'Take back the last tick'],
        ['h', 'Tick the hunk, go to the next'],
        ['m m', 'Mark a review round'],
        ['⇧S ⇧S', 'Submit drafts'],
        ['o', 'Review scope'],
      ],
    },
    {
      title: 'View',
      rows: [
        ['s', 'Split or unified'],
        ['w', 'Wrap long lines'],
        ['t', 'Light, dark or system'],
        ['x', 'Show or hide a large file'],
        ['⌘B', 'Side bar'],
        ['/', 'Filter files'],
        [',', 'Settings'],
        ['?', 'Keyboard shortcuts'],
      ],
    },
  ],
]

// gestures that are not keys read as words beside the caps
const WORDS = new Set(['click', 'right-click', 'hover'])

function Keys({ spec }: { spec: string }) {
  return (
    <dd>
      {spec.split('|').map((way, i) => (
        <Fragment key={way}>
          {i > 0 && <span aria-hidden="true">/</span>}
          {way.split(' ').map((t) => (WORDS.has(t) ? <span key={t}>{t}</span> : <kbd key={t}>{t}</kbd>))}
        </Fragment>
      ))}
    </dd>
  )
}

/** Every key and gesture of the review, on one card. */
export function Help({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Overlay open={open} onClose={onClose} label="Keyboard shortcuts" className="help">
      {/* the card takes focus when it opens, so the close button does not wear a ring it was never tabbed to */}
      {/* ? opened it, so ? closes it; and goes no further, or the review would open it again */}
      <div className="help-panel ov-card" tabIndex={-1} onKeyDown={(e) => e.key === '?' && (e.preventDefault(), e.stopPropagation(), onClose())}>
        <div className="ov-head">
          <h2 className="ov-title">Keyboard shortcuts</h2>
          <IconButton icon={Icon.close} label="Close (Esc)" onClick={onClose} />
        </div>
        <div className="help-grid">
          {COLUMNS.map((col, c) => (
            <div key={c} className="help-col">
              {col.map((g) => (
                <section key={g.title} className="help-group">
                  <h3>{g.title}</h3>
                  <dl>
                    {g.rows.map(([keys, label]) => (
                      <div key={label} className="key-row">
                        <dt>{label}</dt>
                        <Keys spec={keys} />
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          ))}
        </div>
        <p className="help-name">
          <Logo size={16} />
          lods: review, like old days
        </p>
      </div>
    </Overlay>
  )
}
