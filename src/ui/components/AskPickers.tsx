import { useRef, useState } from 'react'
import type { AgentId, AskAgent, AskModel } from '../../types'
import { Icon } from '../icons'
import { AgentLogo } from './AgentLogo'
import { Dropdown, MenuItem } from './Dropdown'

/** how each one reads, which is what sets their answers apart */
const HOW: Record<AgentId, string> = {
  claude: 'Reads and searches the repository',
  codex: 'Reads with commands, in a sandbox',
  agy: 'Opens files, but cannot search',
}

/** the panel's title, and where another agent is picked */
export function AgentPicker({ agent, choices, talking, onPick }: { agent: AskAgent; choices: AskAgent[]; /** a conversation is on screen, which another agent would not carry on */ talking: boolean; onPick: (id: AgentId) => void }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={btn} type="button" className="pick ask-agent" aria-haspopup="menu" aria-expanded={open} title="Pick another agent" onClick={() => setOpen((v) => !v)}>
        <AgentLogo agent={agent.id} size={16} />
        <span className="ask-picked">Ask {agent.name}</span>
        <Icon.caretDown size={11} className="pick-icon" aria-hidden="true" />
      </button>
      <Dropdown open={open} onClose={() => setOpen(false)} anchor={btn} label="Agent" className="ask-agents">
        {choices.map((a) => (
          <MenuItem key={a.id} on={a.id === agent.id} icon={<AgentLogo agent={a.id} size={18} />} title={a.name} sub={HOW[a.id]} onPick={() => (setOpen(false), onPick(a.id))} />
        ))}
        {talking && <p className="menu-note">Another agent starts a new conversation</p>}
      </Dropdown>
    </>
  )
}

/** the model that answers, under the question */
export function ModelPicker({ model, models, onPick }: { model: string; models: AskModel[]; onPick: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const item = (m: AskModel) => <MenuItem key={m.value} on={m.value === model} title={m.name} sub={m.description} onPick={() => (setOpen(false), onPick(m.value))} />
  const earlier = models.filter((m) => m.older)
  return (
    <>
      <button ref={btn} type="button" className="pick ask-model" aria-haspopup="menu" aria-expanded={open} title="Pick another model" onClick={() => setOpen((v) => !v)}>
        <span className="ask-picked">{models.find((m) => m.value === model)?.name ?? model}</span>
        <Icon.caretDown size={11} className="pick-icon" aria-hidden="true" />
      </button>
      <Dropdown open={open} onClose={() => setOpen(false)} anchor={btn} above label="Model" className="ask-models">
        {models.filter((m) => !m.older).map(item)}
        {earlier.length > 0 && (
          <>
            <div className="menu-sep" />
            <div className="menu-label">Earlier models</div>
            {earlier.map(item)}
          </>
        )}
      </Dropdown>
    </>
  )
}
