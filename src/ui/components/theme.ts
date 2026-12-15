import type { ThemeTypes } from '@pierre/diffs'

/** What the reviewer picked, or 'system' to follow the OS. Persisted. */
export type ThemeChoice = ThemeTypes

/** Syntax colours for the code itself, chosen per appearance mode the way an
 *  editor does: one theme for light, one for dark, and the reviewer's OS
 *  decides which is showing. Every name here ships with the renderer already
 *  and loads on demand, so offering the whole set costs nothing up front. */
export interface CodeTheme {
  light: string
  dark: string
}

/** VS Code's own defaults, so the code area matches the workbench chrome the
 *  rest of the UI now borrows. Dark+ and Light+ are what the editor ships
 *  with; both load on demand from the renderer. */
export const DEFAULT_CODE_THEME: CodeTheme = {
  light: 'light-plus',
  dark: 'dark-plus',
}

/** Grouped the way an editor's theme picker is, families kept together. */
export const CODE_THEMES: { group: string; themes: { id: string; label: string }[] }[] = [
  {
    group: 'GitHub',
    themes: [
      { id: 'github-light-high-contrast', label: 'GitHub Light High Contrast' },
      { id: 'github-light-default', label: 'GitHub Light' },
      { id: 'github-dark-high-contrast', label: 'GitHub Dark High Contrast' },
      { id: 'github-dark-default', label: 'GitHub Dark' },
      { id: 'github-dark-dimmed', label: 'GitHub Dark Dimmed' },
    ],
  },
  {
    group: 'VS Code',
    themes: [
      { id: 'light-plus', label: 'Light+' },
      { id: 'dark-plus', label: 'Dark+' },
      { id: 'monokai', label: 'Monokai' },
      { id: 'red', label: 'Red' },
      { id: 'slack-ochin', label: 'Slack Ochin' },
      { id: 'slack-dark', label: 'Slack Dark' },
    ],
  },
  {
    group: 'Popular',
    themes: [
      { id: 'one-light', label: 'One Light' },
      { id: 'one-dark-pro', label: 'One Dark Pro' },
      { id: 'dracula', label: 'Dracula' },
      { id: 'dracula-soft', label: 'Dracula Soft' },
      { id: 'nord', label: 'Nord' },
      { id: 'tokyo-night', label: 'Tokyo Night' },
      { id: 'night-owl', label: 'Night Owl' },
      { id: 'night-owl-light', label: 'Night Owl Light' },
      { id: 'synthwave-84', label: "SynthWave '84" },
      { id: 'laserwave', label: 'LaserWave' },
      { id: 'andromeeda', label: 'Andromeda' },
      { id: 'poimandres', label: 'Poimandres' },
      { id: 'houston', label: 'Houston' },
      { id: 'plastic', label: 'Plastic' },
      { id: 'vesper', label: 'Vesper' },
      { id: 'aurora-x', label: 'Aurora X' },
      { id: 'horizon', label: 'Horizon' },
      { id: 'horizon-bright', label: 'Horizon Bright' },
      { id: 'snazzy-light', label: 'Snazzy Light' },
    ],
  },
  {
    group: 'Solarized & Gruvbox',
    themes: [
      { id: 'solarized-light', label: 'Solarized Light' },
      { id: 'solarized-dark', label: 'Solarized Dark' },
      { id: 'gruvbox-light-soft', label: 'Gruvbox Light Soft' },
      { id: 'gruvbox-light-medium', label: 'Gruvbox Light Medium' },
      { id: 'gruvbox-light-hard', label: 'Gruvbox Light Hard' },
      { id: 'gruvbox-dark-soft', label: 'Gruvbox Dark Soft' },
      { id: 'gruvbox-dark-medium', label: 'Gruvbox Dark Medium' },
      { id: 'gruvbox-dark-hard', label: 'Gruvbox Dark Hard' },
    ],
  },
  {
    group: 'Catppuccin',
    themes: [
      { id: 'catppuccin-latte', label: 'Catppuccin Latte' },
      { id: 'catppuccin-frappe', label: 'Catppuccin Frappé' },
      { id: 'catppuccin-macchiato', label: 'Catppuccin Macchiato' },
      { id: 'catppuccin-mocha', label: 'Catppuccin Mocha' },
    ],
  },
  {
    group: 'Material',
    themes: [
      { id: 'material-theme-lighter', label: 'Material Lighter' },
      { id: 'material-theme', label: 'Material' },
      { id: 'material-theme-darker', label: 'Material Darker' },
      { id: 'material-theme-ocean', label: 'Material Ocean' },
      { id: 'material-theme-palenight', label: 'Material Palenight' },
    ],
  },
  {
    group: 'Ayu, Everforest, Kanagawa, Rosé Pine',
    themes: [
      { id: 'ayu-light', label: 'Ayu Light' },
      { id: 'ayu-mirage', label: 'Ayu Mirage' },
      { id: 'ayu-dark', label: 'Ayu Dark' },
      { id: 'everforest-light', label: 'Everforest Light' },
      { id: 'everforest-dark', label: 'Everforest Dark' },
      { id: 'kanagawa-lotus', label: 'Kanagawa Lotus' },
      { id: 'kanagawa-wave', label: 'Kanagawa Wave' },
      { id: 'kanagawa-dragon', label: 'Kanagawa Dragon' },
      { id: 'rose-pine-dawn', label: 'Rosé Pine Dawn' },
      { id: 'rose-pine', label: 'Rosé Pine' },
      { id: 'rose-pine-moon', label: 'Rosé Pine Moon' },
    ],
  },
  {
    group: 'Minimal',
    themes: [
      { id: 'min-light', label: 'Min Light' },
      { id: 'min-dark', label: 'Min Dark' },
      { id: 'vitesse-light', label: 'Vitesse Light' },
      { id: 'vitesse-dark', label: 'Vitesse Dark' },
      { id: 'vitesse-black', label: 'Vitesse Black' },
    ],
  },
]

/** Shared renderer options. The syntax theme is supplied per render. */
export const THEME = { theme: DEFAULT_CODE_THEME } as const

/** Row tints, gutters and numbers, driven from our own tokens so both themes
 *  follow one palette. The renderer's defaults wash a whole added file in
 *  saturated green; a diff should be readable code with a hint of state, not
 *  a colour field. Custom properties inherit into the shadow root, so
 *  var(--add) here resolves against :root. Sizes the renderer's layout has to
 *  know (separator height and spacing) live beside FileCard's METRICS, not
 *  here, so the two cannot drift apart. */
export const DIFF_CSS = `
  :host {
    --diffs-font-family: var(--mono);
    --diffs-font-size: var(--t-sm);
    --diffs-line-height: 20px;
    /* the change colours themselves: the bars, the selection and the gutter
       button start from these rather than from the renderer's own brighter set */
    --diffs-addition-color-override: var(--add);
    --diffs-deletion-color-override: var(--del);
    --diffs-modified-color-override: var(--accent);
    /* The page under the code is the editor surface, whatever the syntax
       theme: a theme brings its token colours, not its own background, or
       its rows sit on one grey and the comments and separators between
       them on another. */
    --diffs-bg: var(--bg);
    --diffs-bg-context-override: var(--bg);
    --diffs-bg-context-gutter-override: var(--bg);
    --diffs-bg-separator-override: var(--bg2);
    /* the stripes on the empty side of a split row: there is no line here */
    --diffs-bg-buffer-override: color-mix(in srgb, var(--fg) 6%, var(--bg));
    --diffs-fg-number-override: var(--faint);
    /* the number column runs straight into the code: no seam on a tinted row */
    --diffs-gap-style: none;
    /* These four are mix TARGETS, not finished colours: the renderer blends
       them into the page, at the strengths set below (about 8% on a row and
       15% in the gutter). Handing it a pale row colour like #e6ffec meant a
       share of an almost-white green, which came out at 1.01:1 against the
       page — added, removed and context lines were the same colour on screen.
       Give it the saturated token and the blend lands where it is meant to. */
    --diffs-bg-addition-override: var(--add);
    --diffs-bg-deletion-override: var(--del);
    --diffs-bg-addition-number-override: var(--add);
    --diffs-bg-deletion-number-override: var(--del);
    --diffs-bg-addition-emphasis-override: var(--diff-add-emph);
    --diffs-bg-deletion-emphasis-override: var(--diff-del-emph);
    /* a number on a tinted gutter is small text on a tint: the deeper ink */
    --diffs-fg-number-addition-override: var(--add-ink);
    --diffs-fg-number-deletion-override: var(--del-ink);
    /* mix targets too: a hovered row leans towards the text colour, a selected one towards the accent */
    --diffs-bg-hover-override: var(--fg);
    --diffs-bg-selection-override: var(--accent);
  }
  /* How much of its colour a changed row takes. The gutter takes about twice
     the row's share, so the edge of a change is what the eye finds first and
     the code itself stays as legible as the context around it. */
  [data-line][data-line-type="change-addition"], [data-no-newline][data-line-type="change-addition"] { --mix-light: 92%; --mix-dark: 90%; }
  [data-line][data-line-type="change-deletion"], [data-no-newline][data-line-type="change-deletion"] { --mix-light: 93%; --mix-dark: 91%; }
  [data-column-number][data-line-type="change-addition"] { --mix-light: 85%; --mix-dark: 82%; }
  [data-column-number][data-line-type="change-deletion"] { --mix-light: 87%; --mix-dark: 84%; }
  /* one solid 3px edge on the number of every changed line, removed ones included */
  [data-indicators="bars"] [data-column-number][data-line-type^="change"]::before { width: 3px; }
  [data-indicators="bars"] [data-column-number][data-line-type="change-deletion"]::before { background-image: none; background-color: var(--diffs-deletion-base); }
  /* numbers sit 10px off the column edge, the code 12px past them */
  [data-column-number] { padding-right: 10px; }
  [data-line], [data-no-newline] { padding-inline-start: 12px; }
  /* The empty side of a split row is striped, the gutter beside it too, so a
     run of added lines reads as nothing-was-here rather than as blank lines. */
  [data-gutter-buffer="buffer"] {
    background-image: repeating-linear-gradient(-45deg, transparent, transparent calc(3px * 1.414), var(--diffs-bg-buffer) calc(3px * 1.414), var(--diffs-bg-buffer) calc(4px * 1.414));
    background-size: 8px 8px; background-position: 5px 0; background-origin: border-box;
  }
  /* Split view: one hairline between the sides. It is drawn on the new side's
     gutter rather than as a column border, so it can stop for the separator
     bars, which run across both sides in one piece. */
  [data-deletions] { border-right: 0; }
  [data-additions] { border-left: 0; }
  [data-additions] [data-gutter] > :not([data-separator]) { box-shadow: inset 1px 0 0 var(--line); }
  @media (pointer: fine) {
    [data-line][data-hovered], [data-gutter-buffer][data-hovered], [data-column-number][data-hovered], [data-line-annotation][data-hovered], [data-no-newline][data-hovered] {
      --diffs-computed-hovered-line-bg: color-mix(in lab, var(--diffs-computed-editor-active-line-bg) 95%, var(--diffs-hover-mix-target));
    }
  }
  /* "N unmodified lines": a soft bar on the chrome surface, its expand
     control part of the bar rather than a box of its own */
  [data-separator-content] { color: var(--dim); padding-inline: 2px 8px; }
  [data-expand-button] { border: 0; color: var(--faint); }
  [data-expand-button]:hover { color: var(--fg); }
  [data-expand-button] [data-icon] { width: 14px; height: 14px; }
  /* The far end of the bar says what a click there does: "Expand" for a gap
     small enough to open at once, "Expand all" for one opened in steps. In
     split view that end of the bar is drawn by the new side's gutter. */
  [data-additions] [data-gutter] [data-separator="line-info"] [data-separator-wrapper] { display: flex; align-items: center; justify-content: flex-end; padding-right: 10px; }
  [data-additions] [data-gutter] [data-separator-wrapper]:not(:has([data-expand-all-button])) > [data-expand-button]:first-child,
  [data-additions] [data-gutter] [data-separator-wrapper] > [data-expand-all-button],
  [data-unified] [data-separator-wrapper] > [data-expand-all-button] {
    display: flex; min-width: 0; align-self: stretch; align-items: center; padding: 0 2px; background: none; border-radius: 0; font-size: var(--t-sm);
  }
  [data-unified] [data-separator-wrapper] > [data-expand-all-button] { position: absolute; top: 0; bottom: 0; right: 18px; }
  [data-additions] [data-gutter] [data-separator-wrapper]:not(:has([data-expand-all-button])) > [data-expand-button]:first-child [data-icon] { display: none; }
  [data-additions] [data-gutter] [data-separator-wrapper]:not(:has([data-expand-all-button])) > [data-expand-button]:first-child::after { content: "Expand"; }
  [data-unified] [data-separator-wrapper]:not(:has([data-expand-all-button])) > [data-expand-button]::after {
    content: "Expand"; position: absolute; top: 0; bottom: 0; right: 18px; display: flex; align-items: center; font-size: var(--t-sm);
  }
  /* Word-level change. Leaning on fill alone forced a choice between a tint
     strong enough to notice and one pale enough to read a comment through;
     weight carries the signal instead, in both themes and on both sides, so
     the fill can stay light enough for the token on top of it. */
  [data-diff-span] { font-weight: 650; border-radius: 2px; }
`
