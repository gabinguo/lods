import { Overlay } from './Overlay'

interface Props {
  open: boolean
  /** how many files would lose their tick */
  count: number
  onClose: () => void
  onConfirm: () => void
}

/** Asked before every file shown loses its tick. Cancel comes first, so it has the focus and a held Enter changes nothing. */
export function ConfirmUnview({ open, count, onClose, onConfirm }: Props) {
  const files = `${count} file${count === 1 ? '' : 's'}`
  return (
    <Overlay open={open} onClose={onClose} label={`Unview ${files}?`} className="confirm">
      <div className="confirm-panel ov-card">
        <div className="ov-head">
          <h2 className="ov-title">Unview {files}?</h2>
        </div>
        <p className="set-note">Every viewed file shown goes back to unread, with all its hunks. You can undo this with z, but only until you reload the page.</p>
        <div className="ov-foot">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={onConfirm}>
            Unview {files}
          </button>
        </div>
      </div>
    </Overlay>
  )
}
