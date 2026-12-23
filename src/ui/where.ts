// Where a comment sits, in words. A removed line and an added line can carry
// the same number a row apart, so the old side says so.
export function where(c: { lineNumber: number; startLine?: number; side: 'additions' | 'deletions' }) {
  if (c.lineNumber === 0) return 'whole file'
  const old = c.side === 'deletions' ? 'old ' : ''
  return c.startLine ? `${old}lines ${c.startLine}–${c.lineNumber}` : `${old}line ${c.lineNumber}`
}
