import { accessSync, constants, statSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import type { AgentId, AskEvent, AskModel } from '../types.js'

/** One question, ready for an agent's command line. */
export interface Run {
  /** how to answer, for the agent's system prompt or, without one, the top of the question */
  role: string
  prompt: string
  /** a conversation to carry on; absent for a new one */
  session?: string
  /** absent for the agent's own default */
  model?: string
  /** the repository under review, and where the agent runs unless its command says otherwise */
  root: string
  /** outside the repository, and where a diff too large to quote is: the agent has to be able to read it */
  dir: string
}

export interface Command {
  args: string[]
  input: string
  /** set on top of lods's own environment */
  env?: Record<string, string>
  /** where to run it, when being in the repository is enough for the branch to configure it */
  cwd?: string
}

/**
 * A coding agent installed and signed in on this machine. Each one is held to
 * the same promise: it can read, it cannot change anything, and the branch
 * under review, which may be code nobody trusts yet, cannot configure it.
 */
export interface Agent {
  id: AgentId
  name: string
  /** the command, or the one its LODS_ variable names; read each time, so tests can change it */
  bin: () => string
  /** what to tell someone who does not have it */
  missing: string
  command: (run: Run) => Command
  /** a reader for one run: takes each line of output, gives what the panel needs to know */
  reader: (run: Run) => (line: string) => AskEvent[]
  /** what this account can use; empty when it cannot say. Must never spend a question */
  models: (root: string) => Promise<AskModel[]>
}

/** Is this command there to run? Looked up, not run: some take a second to say their version. */
export function installed(bin: string): boolean {
  const places = bin.includes('/') || bin.includes('\\') ? [bin] : (process.env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => join(d, bin))
  const ends = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : ['']
  return places.some((p) => ends.some((end) => {
    try {
      accessSync(p + end, constants.X_OK)
      return statSync(p + end).isFile()
    } catch {
      return false
    }
  }))
}
