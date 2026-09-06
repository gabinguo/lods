import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { repoHasExtension } from './git.js'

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
  /**
   * Show type errors on changed lines. Off by default: a review is about the
   * change, and a project's existing diagnostics are somebody else's problem.
   */
  diagnostics?: boolean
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

const PY_EXT = ['.py', '.pyi']
/** Virtualenv directory names worth looking for when nothing else says where it is. */
const VENV_DIRS = ['.venv', 'venv', 'env', 'myenv', '.env']

const onPath = (cmd: string): boolean => {
  try {
    execFileSync('command', ['-v', cmd], { stdio: 'ignore', shell: '/bin/sh' })
    return true
  } catch {
    return false
  }
}

/**
 * Where this project's Python lives. Checked in the order a developer would
 * expect: what the config says, the virtualenv they have activated in the shell
 * that launched the tool, a conda environment, then the usual directory names.
 */
export function findPython(repoRoot: string, cfg: Config['python']): { interpreter?: string; venv?: string } {
  const abs = (p: string) => (isAbsolute(p) ? p : join(repoRoot, p))

  if (cfg?.interpreter) return { interpreter: abs(cfg.interpreter) }
  if (cfg?.venv) return { venv: abs(cfg.venv), interpreter: join(abs(cfg.venv), 'bin', 'python') }

  // An activated environment is the strongest signal there is: the developer
  // told their shell which Python this project uses.
  const active = process.env.VIRTUAL_ENV || process.env.CONDA_PREFIX
  if (active && existsSync(join(active, 'bin', 'python'))) {
    return { venv: active, interpreter: join(active, 'bin', 'python') }
  }

  for (const dir of VENV_DIRS) {
    const candidate = join(repoRoot, dir)
    if (existsSync(join(candidate, 'bin', 'python'))) return { venv: candidate, interpreter: join(candidate, 'bin', 'python') }
  }
  return {}
}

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
  cfg.diagnostics ??= false
  // Python needs no configuration in the common case: if the repository has
  // Python in it and pyright is installed, wire it up against whichever
  // environment this project uses.
  const wantsPython = !cfg.languages.python && !Object.values(cfg.languages).some((l) => l.extensions.some((e) => PY_EXT.includes(e)))
  if (wantsPython && (cfg.python || repoHasExtension(PY_EXT)) && onPath('pyright-langserver')) {
    const { interpreter, venv } = findPython(repoRoot, cfg.python)
    cfg.languages.python = {
      command: ['pyright-langserver', '--stdio'],
      extensions: [...PY_EXT],
      root: cfg.python?.root,
      settings: {
        python: {
          ...(interpreter ? { pythonPath: interpreter, defaultInterpreterPath: interpreter } : {}),
          ...(venv ? { venvPath: dirname(venv), venv: basename(venv) } : {}),
          analysis: { autoSearchPaths: true, useLibraryCodeForTypes: true, diagnosticMode: 'openFilesOnly' },
        },
      },
    }
  }
  return cfg
}
