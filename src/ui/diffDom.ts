/**
 * Reading line numbers back out of the diff renderer.
 *
 * A rendered row carries its number as `data-line` on one of its two columns
 * and as `data-column-number` on the other, so any code that walks rows and
 * reads only `data-line` sees half the file — and, worse, quietly reads 0 or
 * climbs to a neighbouring row for the rest. Every walker uses these two.
 */
export const LINE_ROW = '[data-line], [data-column-number]'

/** The 1-based line a rendered row stands for, or 0 when it carries neither. */
export const lineOf = (row: HTMLElement): number => Number(row.dataset.line ?? row.dataset.columnNumber ?? 0)

/** The same row, addressed by number — for scrolling one line into view. */
export const rowSelector = (line: number) => `[data-line="${line}"], [data-column-number="${line}"], [data-line-number="${line}"]`
