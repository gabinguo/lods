import type { ComponentProps } from 'react'
import type { Placed } from '../anchor'
import { Overlay } from './Overlay'
import { Thread } from './Thread'
import { IconButton } from './ui'
import { Icon } from '../icons'
import { where } from '../where'

type Handlers = Pick<ComponentProps<typeof Thread>, 'onUpdate' | 'onReply' | 'onDelete'>

/**
 * A comment whose line this diff no longer contains. The thread is still the
 * reviewer's work — it opens here, with the code it was written against, so
 * rewritten lines never swallow the thinking that went into them.
 */
export function Orphan({ comment: orphan, onClose, onUpdate, onReply, onDelete }: { comment: Placed | null; onClose: () => void } & Handlers) {
  return (
    <Overlay open={!!orphan} onClose={onClose} label="Comment outside this diff" className="orphan">
      {orphan && (
        <div className="orphan-panel">
          <div className="orphan-head">
            <span className="orphan-title">Comment outside this diff</span>
            <IconButton icon={Icon.close} label="Close" onClick={onClose} />
          </div>
          <div className="orphan-body">
            <div className="orphan-where">
              <span className="mono">{orphan.filePath}</span>
              <span className="dim">
                {where(orphan)}
              </span>
            </div>
            <p className="orphan-note">
              {orphan.outdated
                ? 'The code this was written about has been changed or removed since. The thread is kept, with that code.'
                : 'Its line is not part of the diff you are looking at. The thread is kept, with the code it was written about.'}
            </p>
            {/* an outdated thread shows its code itself */}
            {orphan.lineContent && !orphan.outdated && <pre className="orphan-code mono">{orphan.lineContent}</pre>}
            <Thread
              comment={orphan}
              onUpdate={onUpdate}
              onReply={onReply}
              onDelete={onDelete}
            />
          </div>
        </div>
      )}
    </Overlay>
  )
}
