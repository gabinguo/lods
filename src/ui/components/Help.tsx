import { Overlay } from './Overlay'

/** Every key and gesture of the review, on one card. */
export function Help({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Overlay open={open} onClose={onClose} label="Keyboard shortcuts" className="help">
      <table>
        <tbody>
          <tr><td><kbd>j</kbd> / <kbd>k</kbd></td><td>next / previous file</td></tr>
          <tr><td><kbd>n</kbd> / <kbd>p</kbd></td><td>next / previous change block</td></tr>
          <tr><td><kbd>]</kbd> / <kbd>[</kbd></td><td>next / previous comment</td></tr>
          <tr><td><kbd>c</kbd></td><td>comment on the current change</td></tr>
          <tr><td><kbd>v</kbd></td><td>toggle viewed on current file</td></tr>
          <tr><td><kbd>h</kbd></td><td>tick the hunk at the cursor viewed, go to the next change</td></tr>
          <tr><td><kbd>x</kbd></td><td>collapse / expand current file</td></tr>
          <tr><td><kbd>/</kbd></td><td>filter files</td></tr>
          <tr><td><kbd>o</kbd></td><td>review scope: which folders are in the review</td></tr>
          <tr><td><kbd>m</kbd></td><td>mark a review round (enables “since round N”)</td></tr>
          <tr><td><kbd>S</kbd></td><td>submit review (publish all drafts)</td></tr>
          <tr><td><kbd>s</kbd></td><td>split / unified</td></tr>
          <tr><td><kbd>t</kbd></td><td>light / dark / follow the system</td></tr>
          <tr><td><kbd>a</kbd></td><td>collapse / expand every file</td></tr>
          <tr><td><kbd>,</kbd></td><td>settings</td></tr>
          <tr><td><kbd>⇧↵</kbd> / <kbd>⌘↵</kbd></td><td>post comment</td></tr>
          <tr><td><kbd>⌘</kbd>+click</td><td>go to definition, or references when already on it</td></tr>
          <tr><td><kbd>⌥</kbd>+click</td><td>find references</td></tr>
          <tr><td>right-click</td><td>definition, references, copy location</td></tr>
          <tr><td>hover</td><td>type info</td></tr>
          <tr><td><kbd>⌫</kbd> / <kbd>Esc</kbd></td><td>back / close Reference panel</td></tr>
          <tr><td><kbd>⌘B</kbd></td><td>show / hide the side bar</td></tr>
          <tr><td><kbd>⌘P</kbd></td><td>go to file</td></tr>
          <tr><td><kbd>⌘⇧P</kbd> / <kbd>F1</kbd></td><td>command palette</td></tr>
          <tr><td><kbd>?</kbd></td><td>this help</td></tr>
        </tbody>
      </table>
    </Overlay>
  )
}
