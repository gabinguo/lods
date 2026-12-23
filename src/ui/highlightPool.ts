import { useEffect } from 'react'
import type { FileDiffMetadata } from '@pierre/diffs'
import { useWorkerPool } from '@pierre/diffs/react'
import type { WorkerInitializationRenderOptions, WorkerPoolOptions } from '@pierre/diffs/worker'
import HighlightWorker from '@pierre/diffs/worker/worker.js?worker'
import type { CodeTheme } from './components/theme'

/**
 * Syntax colours are worked out off the page's own thread. A whole file has to
 * be read to colour any of it, which for a few thousand lines takes seconds:
 * the rows are drawn plain at once, and take their colours when those arrive.
 */
export const poolOptions: WorkerPoolOptions = {
  workerFactory: () => new HighlightWorker(),
  // one for the file on the page, one for the file after it, one for a file just left
  poolSize: 3,
  // coloured files kept for coming back to; a long one holds tens of megabytes
  totalASTLRUCacheSize: 12,
}

export const highlighterOptions = (theme: CodeTheme): WorkerInitializationRenderOptions => ({
  theme,
  // what puts a column on every token, for go to definition and hover cards
  useTokenTransformer: true,
})

/** Keep the workers on the chosen theme, and have the file read next coloured before it is opened. */
export function useHighlightPool(theme: CodeTheme, next: FileDiffMetadata | undefined) {
  const pool = useWorkerPool()
  useEffect(() => void pool?.setRenderOptions({ theme }).catch(console.error), [pool, theme])
  useEffect(() => {
    // a rejection is a theme change, or no workers: the file is coloured when it is opened
    if (next?.cacheKey && pool?.isWorkingPool()) pool.primeDiffHighlightCache(next).catch(() => {})
  }, [pool, theme, next])
}
