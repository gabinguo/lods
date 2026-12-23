import { useState, type ComponentType } from 'react'
import type { IconProps } from '@phosphor-icons/react'
import type { Meta } from '../../types'
import type { DiffStyle } from '../App'
import { Overlay } from './Overlay'
import { IconButton } from './ui'
import { Icon } from '../icons'
import { CODE_THEMES, DEFAULT_CODE_THEME, type CodeTheme, type ThemeChoice } from './theme'

/**
 * Everything the reviewer can change, in one place.
 *
 * Two kinds of setting live here and the panel says which is which. Appearance
 * and the review base are the reviewer's own, remembered in this browser. The
 * rest — how big a file has to be before it starts collapsed, whether type
 * errors show — have a project answer in .lods.json that is committed
 * and shared; changing one here overrides it for you only, and says so, with a
 * way back to the project value. A settings panel that silently disagreed with
 * a file in the repo would be worse than no panel.
 */

type Page = 'appearance' | 'review' | 'project'

type Glyph = ComponentType<IconProps>

const PAGES: { id: Page; label: string; icon: Glyph }[] = [
  { id: 'appearance', label: 'Appearance', icon: Icon.themeSystem },
  { id: 'review', label: 'Review', icon: Icon.diff },
  { id: 'project', label: 'Project', icon: Icon.project },
]

const THEME_MODE_LABEL: Record<ThemeChoice, string> = { light: 'Light', dark: 'Dark', system: 'System' }

const THEMES: { value: ThemeChoice; label: string; icon: Glyph }[] = [
  { value: 'light', label: 'Light', icon: Icon.themeLight },
  { value: 'dark', label: 'Dark', icon: Icon.themeDark },
  { value: 'system', label: 'System', icon: Icon.themeSystem },
]

type LineMode = 'scroll' | 'wrap'
const LINES: { value: LineMode; label: string }[] = [
  { value: 'scroll', label: 'Scroll' },
  { value: 'wrap', label: 'Wrap' },
]

const LAYOUTS: { value: DiffStyle; label: string; icon: Glyph }[] = [
  { value: 'split', label: 'Split', icon: Icon.split },
  { value: 'unified', label: 'Unified', icon: Icon.unified },
]

/** One editor-style theme picker, grouped by family the way VS Code's is. */
function ThemePicker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      {CODE_THEMES.map((g) => (
        <optgroup key={g.group} label={g.group}>
          {g.themes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string; icon?: Glyph }[]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} className={value === o.value ? 'on' : ''} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.icon && <o.icon size={14} aria-hidden="true" />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** One row: what it is on the left, the control on the right, why underneath. */
function Row({ label, hint, keyHint, children }: { label: string; hint?: React.ReactNode; keyHint?: string; children: React.ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-label">
        <span>
          {label}
          {keyHint && <kbd>{keyHint}</kbd>}
        </span>
        {hint && <span className="set-hint">{hint}</span>}
      </div>
      <div className="set-control">{children}</div>
    </div>
  )
}

/** Says a value differs from the committed project config, and offers the way back. */
function Overridden({ project, onReset }: { project: string; onReset: () => void }) {
  return (
    <>
      Overridden for you. This project sets <b>{project}</b>.{' '}
      <button className="linkish" onClick={onReset}>
        use the project value
      </button>
    </>
  )
}

interface Props {
  open: boolean
  onClose: () => void
  meta: Meta
  theme: ThemeChoice
  onTheme: (t: ThemeChoice) => void
  diffStyle: DiffStyle
  onDiffStyle: (s: DiffStyle) => void
  wrapLines: boolean
  onWrapLines: (v: boolean) => void
  /** null follows the project config */
  diagnostics: boolean | null
  onDiagnostics: (v: boolean | null) => void
  /** null follows the project config */
  collapseOver: number | null
  onCollapseOver: (v: number | null) => void
  codeTheme: CodeTheme
  onCodeTheme: (t: CodeTheme) => void
  onBase: (base: string | null) => void
  onShowKeys: () => void
}

export function Settings(p: Props) {
  const { meta } = p
  const collapse = p.collapseOver ?? meta.collapseOver
  const diags = p.diagnostics ?? meta.diagnostics

  const [page, setPage] = useState<Page>('appearance')
  const current = PAGES.find((x) => x.id === page)!

  return (
    <Overlay open={p.open} onClose={p.onClose} label="Settings" className="settings">
      {/* the card takes the focus on open, as the shortcuts card does; Tab goes on to the sections */}
      <div className="set-panel ov-card" tabIndex={-1}>
        <nav className="set-nav" aria-label="Settings sections">
          <div className="set-nav-title" aria-hidden="true">
            Settings
          </div>
          {PAGES.map((x) => (
            <button
              key={x.id}
              className={page === x.id ? 'on' : ''}
              aria-current={page === x.id ? 'page' : undefined}
              onClick={() => setPage(x.id)}
            >
              <x.icon size={16} aria-hidden="true" />
              {x.label}
            </button>
          ))}
          <div className="set-nav-foot">
            <button onClick={p.onShowKeys}>
              <Icon.keyboard size={16} aria-hidden="true" />
              Keyboard shortcuts
              <kbd aria-hidden="true">?</kbd>
            </button>
          </div>
        </nav>

        <div className="set-pane">
          <div className="ov-head">
            <h2 className="ov-title">{current.label}</h2>
            <IconButton icon={Icon.close} label="Close settings (Esc)" onClick={p.onClose} />
          </div>
          <div className="set-scroll">
            {page === 'appearance' && (
              <>
                <section>
                  <h3>Interface</h3>
                  <Row label="Theme" keyHint="t" hint="Remembered in this browser.">
                    <Segmented value={p.theme} options={THEMES} onChange={p.onTheme} label="Colour theme" />
                  </Row>
                  <Row label="Diff layout" keyHint="s" hint="One column is used when a side panel leaves no room for two.">
                    <Segmented value={p.diffStyle} options={LAYOUTS} onChange={p.onDiffStyle} label="Diff layout" />
                  </Row>
                  <Row label="Long lines" keyHint="w" hint="Wrap keeps the end of a long line on screen, in split view above all.">
                    <Segmented value={p.wrapLines ? 'wrap' : 'scroll'} options={LINES} onChange={(v) => p.onWrapLines(v === 'wrap')} label="Long lines" />
                  </Row>
                </section>

                <section>
                  <h3>
                    Syntax colours <span className="dim">· the code itself</span>
                  </h3>
                  <p className="set-note">
                    One theme per appearance mode, the way an editor does it — so “{THEME_MODE_LABEL[p.theme]}” decides
                    which of the two you are looking at right now. The whole review re-colours as soon as you close this
                    panel. For a long session, the GitHub High Contrast pair is the one built to clear 4.5:1 on a tinted
                    diff row.
                  </p>
                  <Row label="Light theme" hint="Used when the interface is light.">
                    <ThemePicker value={p.codeTheme.light} label="Syntax theme for light mode" onChange={(light) => p.onCodeTheme({ ...p.codeTheme, light })} />
                  </Row>
                  <Row label="Dark theme" hint="Used when the interface is dark.">
                    <ThemePicker value={p.codeTheme.dark} label="Syntax theme for dark mode" onChange={(dark) => p.onCodeTheme({ ...p.codeTheme, dark })} />
                  </Row>
                  {(p.codeTheme.light !== DEFAULT_CODE_THEME.light || p.codeTheme.dark !== DEFAULT_CODE_THEME.dark) && (
                    <p className="set-note reset-note">
                      The default pair is VS Code’s own Light+ and Dark+, so the code reads the way it does in the
                      editor.{' '}
                      <button className="linkish" onClick={() => p.onCodeTheme(DEFAULT_CODE_THEME)}>
                        restore it
                      </button>
                    </p>
                  )}
                </section>
              </>
            )}

            {page === 'review' && (
              <>
                <section>
                  <h3>What you are reviewing</h3>
                  <Row
                    label="Base"
                    hint={
                      meta.baseError ? (
                        <span className="warn-text">{meta.baseError}</span>
                      ) : (
                        'Everything between this and your working tree. Changing it reloads the review.'
                      )
                    }
                  >
                    <select value={meta.base ?? ''} aria-label="Review base" onChange={(e) => p.onBase(e.target.value || null)}>
                      <option value="">working tree only (HEAD)</option>
                      {/* a base from the command line that is not a listed ref still has to show as the choice */}
                      {meta.base && !meta.refs.includes(meta.base) && <option value={meta.base}>since {meta.base}</option>}
                      {meta.refs.map((r) => (
                        <option key={r} value={r}>
                          since {r}
                        </option>
                      ))}
                    </select>
                  </Row>
                </section>

                <section>
                  <h3>Reading the diff</h3>
                  <Row
                    label="Collapse files over"
                    hint={
                      p.collapseOver !== null ? (
                        <Overridden
                          project={meta.collapseOver === 0 ? 'no limit' : `${meta.collapseOver} lines`}
                          onReset={() => p.onCollapseOver(null)}
                        />
                      ) : (
                        'Big files start behind a “Show anyway” control so the review opens fast. 0 never collapses.'
                      )
                    }
                  >
                    <span className="num-field">
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={collapse}
                        aria-label="Collapse files with more changed lines than this"
                        onChange={(e) => {
                          const n = Number(e.target.value)
                          p.onCollapseOver(Number.isFinite(n) && n >= 0 ? n : 0)
                        }}
                      />
                      <span className="dim">changed lines</span>
                    </span>
                  </Row>
                  <Row
                    label="Show type errors"
                    hint={
                      p.diagnostics !== null ? (
                        <Overridden project={meta.diagnostics ? 'on' : 'off'} onReset={() => p.onDiagnostics(null)} />
                      ) : (
                        'Errors on changed lines only. Off by default: a project’s existing diagnostics belong to whoever owns them.'
                      )
                    }
                  >
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={diags}
                        aria-label="Show type errors on changed lines"
                        onChange={(e) => p.onDiagnostics(e.target.checked)}
                      />
                      <span>{diags ? 'On' : 'Off'}</span>
                    </label>
                  </Row>
                </section>
              </>
            )}

            {page === 'project' && (
              <section>
                <h3>
                  From <code>.lods.json</code>
                </h3>
                <p className="set-note">
                  Committed with the repository, so everyone reviewing it reads the same diff. Edit the file to change
                  these.
                </p>
                <Row label="Excluded from the review" hint="Kept out entirely — lockfiles, generated output, vendored trees.">
                  {meta.excluded.length ? (
                    <span className="chips">
                      {meta.excluded.map((g) => (
                        <code key={g}>{g}</code>
                      ))}
                    </span>
                  ) : (
                    <span className="dim">nothing excluded</span>
                  )}
                </Row>
                <Row label="Language servers" hint="Review-time navigation has to see the same dependencies as development time.">
                  {meta.environments.length ? (
                    <span className="envs">
                      {meta.environments.map((e) => (
                        <span key={e.name} className="env-line" title={e.detail || 'no interpreter resolved'}>
                          {e.name} <span className="dim mono">{e.detail ? e.detail.replace(/^.*\/([^/]+\/bin\/[^/]+)$/, '$1') : 'default'}</span>
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="dim">TypeScript only</span>
                  )}
                </Row>
              </section>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  )
}
