import { useEffect, useState } from 'react'
import type { AgentId, AskAgent } from '../types'
import { api } from './api'
import { useStored } from './useStored'

/** for one the server has not listed: the list is on its way, or the agent has been removed since */
const NAMES: Record<AgentId, string> = { claude: 'Claude', codex: 'Codex', agy: 'Antigravity' }

/**
 * Which agent the Ask panel talks to, held above it because the toolbar and the
 * palette name it too.
 */
export function useAskAgent(open: boolean) {
  const [saved, choose] = useStored<AgentId>('askAgent', 'claude')
  /** null until the server has answered */
  const [list, setList] = useState<AskAgent[] | null>(null)
  /** whose conversation is on the panel; it stays theirs whatever is preferred */
  const [talking, setTalking] = useState<AgentId | null>(null)
  // asked for each time the panel opens, so one installed meanwhile shows up,
  // and once before that for the toolbar's sake
  useEffect(() => {
    if (open || !list) api.askAgents().then(setList, () => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // one no longer installed gives way without being forgotten: it may come back
  const next = !list || list.some((a) => a.id === saved) ? saved : (list[0]?.id ?? 'claude')
  const id = talking ?? next
  const name = list?.find((a) => a.id === id)?.name ?? NAMES[id]
  // a conversation can outlive its agent's removal: it is still named, and the way out is here
  const choices = !list || list.some((a) => a.id === id) ? (list ?? []) : [...list, { id, name }]
  return { id, name, next, choices, choose, setTalking }
}
