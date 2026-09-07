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
 *  var(--add) here resolves against :root. */
export const DIFF_CSS = `
  :host {
    --diffs-font-family: var(--mono);
    --diffs-font-size: var(--t-sm);
    --diffs-bg-context-override: var(--bg);
    --diffs-bg-context-gutter-override: var(--bg);
    --diffs-bg-separator-override: var(--bg2);
    --diffs-bg-buffer-override: var(--bg);
    --diffs-fg-number-override: var(--dim);
    /* These four are mix TARGETS, not finished colours: the renderer blends
       them into the page at 12% on a row and 9% in the gutter. Handing it a
       pale row colour like #e6ffec meant 12% of an almost-white green, which
       came out at 1.01:1 against the page — added, removed and context lines
       were the same colour on screen. Give it the saturated token and the
       blend lands where the pale colour was meant to. */
    --diffs-bg-addition-override: var(--add);
    --diffs-bg-deletion-override: var(--del);
    --diffs-bg-addition-number-override: var(--add);
    --diffs-bg-deletion-number-override: var(--del);
    --diffs-bg-addition-emphasis-override: var(--diff-add-emph);
    --diffs-bg-deletion-emphasis-override: var(--diff-del-emph);
    --diffs-fg-number-addition-override: color-mix(in srgb, var(--add) 85%, var(--fg));
    --diffs-fg-number-deletion-override: color-mix(in srgb, var(--del) 85%, var(--fg));
    --diffs-bg-hover-override: color-mix(in srgb, var(--fg) 4%, transparent);
    --diffs-bg-selection-override: var(--hl);
  }
  /* Word-level change. Leaning on fill alone forced a choice between a tint
     strong enough to notice and one pale enough to read a comment through;
     weight carries the signal instead, in both themes and on both sides, so
     the fill can stay light enough for the token on top of it. */
  [data-diff-span] { font-weight: 650; border-radius: 2px; }
`
