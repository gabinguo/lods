import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'

/** One external language server, spoken to over LSP on stdio. */
export interface LspServer {
  /** e.g. ["pyright-langserver", "--stdio"] */
  command: string[]
  /** file extensions this server owns, e.g. [".py"] */
  extensions: string[]
  /** project root for the server, relative to the repo root (default ".") */
  root?: string
  /** sent as initializationOptions and workspace/didChangeConfiguration */
  settings?: unknown
  env?: Record<string, string>
}

export interface Config {
  /**
   * Paths kept out of the review entirely — lockfiles, generated code, vendored
   * trees. Git pathspec globs, matched from the repository root.
   */
  exclude?: string[]
  /** Files larger than this many changed lines start collapsed (default 500; 0 disables). */
  collapseOver?: number
  typescript?: {
    /** directory holding tsconfig*.json, relative to repo root (default: repo root) */
    root?: string
    /** explicit tsconfig files (relative to typescript.root); default: every tsconfig*.json in root */
    tsconfig?: string[]
  }
  /** sugar for the common Python case; expands to a pyright entry in `languages` */
  python?: {
    /** virtualenv directory, relative to repo root, e.g. ".venv" */
    venv?: string
    /** or an interpreter path directly */
    interpreter?: string
    root?: string
  }
  languages?: Record<string, LspServer>
}

export const CONFIG_FILE = '.review-lods.json'

/**
 * Review-time language intelligence needs the same dependency environment as
 * development time. Config lives in the repo (committable) or is passed with
 * --config. Everything is optional; with no file, TypeScript still works from
 * the repo root.
 */
export function loadConfig(repoRoot: string, override?: string): Config {
  const file = override ? resolve(override) : join(repoRoot, CONFIG_FILE)
  const cfg: Config = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {}
  cfg.languages ??= {}
  cfg.exclude ??= []
  cfg.collapseOver ??= 500
  if (cfg.python && !cfg.languages.python) {
    const py = cfg.python.interpreter ?? (cfg.python.venv ? join(cfg.python.venv, 'bin', 'python') : undefined)
    const abs = py && (isAbsolute(py) ? py : join(repoRoot, py))
    const venvAbs = cfg.python.venv && (isAbsolute(cfg.python.venv) ? cfg.python.venv : join(repoRoot, cfg.python.venv))
    cfg.languages.python = {
      command: ['pyright-langserver', '--stdio'],
      extensions: ['.py', '.pyi'],
      root: cfg.python.root,
      settings: {
        python: {
          ...(abs ? { pythonPath: abs, defaultInterpreterPath: abs } : {}),
          ...(venvAbs ? { venvPath: dirname(venvAbs), venv: basename(venvAbs) } : {}),
          analysis: { autoSearchPaths: true, useLibraryCodeForTypes: true, diagnosticMode: 'openFilesOnly' },
        },
      },
    }
  }
  return cfg
}
