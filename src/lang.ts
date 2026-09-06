import ts from 'typescript'
import { statSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { readdirSync } from 'node:fs'

export interface Location {
  path: string // repo-relative, or absolute when outside the repo
  external: boolean
  line: number // 1-based
  col: number // 0-based
  name?: string
  kind?: string
  /** true when this hit is the symbol's declaration rather than a use of it */
  declaration?: boolean
  preview: string
}

export interface Diagnostic {
  line: number
  col: number
  message: string
  code: number
  severity: 'error' | 'warning'
}

/**
 * TypeScript language service over the worktree, so the reviewer can jump to
 * definitions and see types like in an editor. Lazily built on first use.
 * ponytail: worktree only — in per-commit mode positions may drift if the file
 * changed after that commit. Snapshot files at the commit if it bites.
 */
export class Lang {
  private service: ts.LanguageService
  private files = new Set<string>()
  private versions = new Map<string, string>()

  constructor(readonly root: string, readonly configPath: string, readonly repoRoot: string = root) {
    const cfg = ts.readConfigFile(configPath, ts.sys.readFile)
    const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, root)
    for (const f of parsed.fileNames) this.files.add(f)
    const host: ts.LanguageServiceHost = {
      getScriptFileNames: () => [...this.files],
      getScriptVersion: (f) => {
        try {
          return String(statSync(f).mtimeMs)
        } catch {
          return '0'
        }
      },
      getScriptSnapshot: (f) => {
        const text = ts.sys.readFile(f)
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text)
      },
      getCompilationSettings: () => ({ ...parsed.options, allowJs: parsed.options.allowJs ?? true }),
      getCurrentDirectory: () => root,
      getDefaultLibFileName: ts.getDefaultLibFilePath,
      fileExists: ts.sys.fileExists,
      readFile: ts.sys.readFile,
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
    }
    this.service = ts.createLanguageService(host, ts.createDocumentRegistry())
  }

  has(path: string) {
    return this.files.has(this.abs(path))
  }

  /** Paths on the wire are relative to the repository, not to this tsconfig's directory. */
  private abs(path: string) {
    return isAbsolute(path) ? path : join(this.repoRoot, path)
  }

  private source(path: string): ts.SourceFile {
    const abs = this.abs(path)
    if (!this.files.has(abs)) this.files.add(abs) // file outside tsconfig include — adopt it
    const sf = this.service.getProgram()?.getSourceFile(abs)
    if (!sf) throw new Error(`not a source file: ${path}`)
    return sf
  }

  private toLocation(fileName: string, span: ts.TextSpan, extra: Partial<Location> = {}): Location | null {
    const sf = this.service.getProgram()?.getSourceFile(fileName)
    if (!sf) return null
    const { line, character } = sf.getLineAndCharacterOfPosition(span.start)
    const rel = relative(this.repoRoot, fileName)
    const external = rel.startsWith('..') || isAbsolute(rel)
    const lineStart = sf.getPositionOfLineAndCharacter(line, 0)
    const lineEnd = sf.getLineEndOfPosition(lineStart)
    return { path: external ? fileName : rel, external, line: line + 1, col: character, preview: sf.text.slice(lineStart, lineEnd).trim(), ...extra }
  }

  private pos(path: string, line: number, col: number) {
    const sf = this.source(path)
    return { sf, pos: sf.getPositionOfLineAndCharacter(line - 1, col) }
  }

  definition(path: string, line: number, col: number): Location[] {
    const { sf, pos } = this.pos(path, line, col)
    const defs = this.service.getDefinitionAtPosition(sf.fileName, pos) ?? []
    return defs.map((d) => this.toLocation(d.fileName, d.textSpan, { name: d.name, kind: d.kind })).filter((x): x is Location => !!x)
  }

  references(path: string, line: number, col: number): Location[] {
    const { sf, pos } = this.pos(path, line, col)
    const refs = this.service.getReferencesAtPosition(sf.fileName, pos) ?? []
    // ponytail: hard cap; paginate if a symbol with 1k+ refs ever matters in review.
    const defs = new Set(
      (this.service.getDefinitionAtPosition(sf.fileName, pos) ?? []).map((d) => `${d.fileName}:${d.textSpan.start}`),
    )
    return refs
      .slice(0, 300)
      .map((r) => this.toLocation(r.fileName, r.textSpan, { declaration: defs.has(`${r.fileName}:${r.textSpan.start}`) }))
      .filter((x): x is Location => !!x)
  }

  hover(path: string, line: number, col: number): { text: string; docs: string } | null {
    const { sf, pos } = this.pos(path, line, col)
    const info = this.service.getQuickInfoAtPosition(sf.fileName, pos)
    if (!info) return null
    return { text: ts.displayPartsToString(info.displayParts), docs: ts.displayPartsToString(info.documentation) }
  }

  diagnostics(path: string): Diagnostic[] {
    const sf = this.source(path)
    const all = [...this.service.getSyntacticDiagnostics(sf.fileName), ...this.service.getSemanticDiagnostics(sf.fileName)]
    return all.map((d) => {
      const { line, character } = sf.getLineAndCharacterOfPosition(d.start ?? 0)
      return {
        line: line + 1,
        col: character,
        message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
        code: d.code,
        severity: d.category === ts.DiagnosticCategory.Error ? 'error' : 'warning',
      }
    })
  }
}

/**
 * Repos often have several tsconfigs (app / server / test). Route each file to
 * the first config whose file list contains it; fall back to the first config,
 * which adopts the file with its own settings.
 * `typescript.root` / `typescript.tsconfig` in .review-lods.json point at a package in a monorepo.
 */
export class Workspace {
  private langs: Lang[]

  constructor(readonly root: string, opts: { tsconfig?: string[]; repoRoot?: string } = {}) {
    const configs =
      opts.tsconfig ?? readdirSync(root).filter((f) => /^tsconfig.*\.json$/.test(f)).sort((a, b) => (a === 'tsconfig.json' ? -1 : b === 'tsconfig.json' ? 1 : a.localeCompare(b)))
    if (!configs.length) throw new Error(`no tsconfig*.json in ${root} — set typescript.root / typescript.tsconfig in .review-lods.json`)
    this.langs = configs.map((c) => new Lang(root, isAbsolute(c) ? c : join(root, c), opts.repoRoot ?? root))
  }

  for(path: string): Lang {
    return this.langs.find((l) => l.has(path)) ?? this.langs[0]
  }
}
