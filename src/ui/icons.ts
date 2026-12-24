/**
 * the one icon vocabulary of the app: Phosphor, regular weight, 16px unless the
 * caller says otherwise (main.tsx sets the default). Named by what they mean
 * here rather than by what they draw, so one action keeps one picture
 * wherever it appears: the rail, a menu, the palette, a tooltip's button.
 */
import {
  ArrowBendUpLeftIcon,
  ArrowCounterClockwiseIcon,
  ArrowDownIcon,
  ArrowElbowDownLeftIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ArrowsOutLineVerticalIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CaretUpIcon,
  ChatCircleTextIcon,
  ChatsCircleIcon,
  ChatTextIcon,
  CheckIcon,
  CheckCircleIcon,
  CircleHalfIcon,
  CircleNotchIcon,
  CloudSlashIcon,
  CodeIcon,
  ColumnsIcon,
  CommandIcon,
  CopyIcon,
  CornersInIcon,
  CornersOutIcon,
  FileIcon,
  FilesIcon,
  FlagIcon,
  FolderSimpleIcon,
  FunnelSimpleIcon,
  GearSixIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitDiffIcon,
  GitPullRequestIcon,
  InfoIcon,
  KeyboardIcon,
  ListBulletsIcon,
  MagnifyingGlassIcon,
  MarkdownLogoIcon,
  MoonIcon,
  NotePencilIcon,
  PaperPlaneRightIcon,
  PencilSimpleIcon,
  RowsIcon,
  StopIcon,
  SunIcon,
  TrashIcon,
  TreeViewIcon,
  WarningCircleIcon,
  XIcon,
  IconBase,
  type Icon as Glyph,
  type IconWeight,
} from '@phosphor-icons/react'
import { createElement as el, forwardRef, type ReactElement } from 'react'

// Phosphor has no picture for this one: drawn after VS Code's, where people know it from
const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 16, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const FOLD_FOLDERS = new Map<IconWeight, ReactElement>([
  ['regular', el('g', stroke, el('rect', { x: 40, y: 40, width: 136, height: 136, rx: 24 }), el('path', { d: 'M80 108h56M80 216h96a40 40 0 0 0 40-40V80' }))],
])
const FoldFoldersIcon: Glyph = forwardRef((props, ref) => el(IconBase, { ref, ...props, weights: FOLD_FOLDERS }))
FoldFoldersIcon.displayName = 'FoldFoldersIcon'

export const Icon = {
  // the rail
  explorer: FilesIcon,
  rounds: GitPullRequestIcon,
  comments: ChatsCircleIcon,
  settings: GearSixIcon,
  themeSystem: CircleHalfIcon,
  themeLight: SunIcon,
  themeDark: MoonIcon,
  // finding and narrowing
  search: MagnifyingGlassIcon,
  scope: FunnelSimpleIcon,
  asTree: TreeViewIcon,
  asList: ListBulletsIcon,
  collapseAll: FoldFoldersIcon,
  command: CommandIcon,
  expandAll: ArrowsOutLineVerticalIcon,
  // disclosure and movement
  caretDown: CaretDownIcon,
  caretRight: CaretRightIcon,
  caretUp: CaretUpIcon,
  caretLeft: CaretLeftIcon,
  arrowRight: ArrowRightIcon,
  arrowLeft: ArrowLeftIcon,
  arrowUp: ArrowUpIcon,
  arrowDown: ArrowDownIcon,
  enter: ArrowElbowDownLeftIcon,
  // reading a file
  viewed: CheckCircleIcon,
  check: CheckIcon,
  wholeFile: CornersOutIcon,
  changesOnly: CornersInIcon,
  expandLines: ArrowsOutLineVerticalIcon,
  split: ColumnsIcon,
  unified: RowsIcon,
  reference: CodeIcon,
  file: FileIcon,
  // comments
  comment: ChatCircleTextIcon,
  commentFile: ChatTextIcon,
  draft: NotePencilIcon,
  reply: ArrowBendUpLeftIcon,
  reopen: ArrowCounterClockwiseIcon,
  edit: PencilSimpleIcon,
  copy: CopyIcon,
  trash: TrashIcon,
  markdown: MarkdownLogoIcon,
  submit: PaperPlaneRightIcon,
  // asking an agent
  send: ArrowUpIcon,
  stop: StopIcon,
  busy: CircleNotchIcon,
  // the review
  branch: GitBranchIcon,
  commit: GitCommitIcon,
  round: FlagIcon,
  keyboard: KeyboardIcon,
  // settings pages
  diff: GitDiffIcon,
  project: FolderSimpleIcon,
  // state
  warning: WarningCircleIcon,
  info: InfoIcon,
  offline: CloudSlashIcon,
  close: XIcon,
} as const
