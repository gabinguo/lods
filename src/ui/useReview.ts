import { useCallback, useEffect, useRef, useState } from 'react'
import type { Comment, Meta } from '../types'
import { Refused, api, diffUrl, errorText, forget, unchanged } from './api'
import { news } from './replies'

/**
 * What the server knows about the review being read: its metadata, the patch
 * of the current view and the comments, kept fresh by a poll. `say` hears about
 * what an agent did to the comments; it must keep its identity.
 */
export function useReview(commit: string, say: (message: string) => void) {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [patch, setPatch] = useState('')
  // untracked files listed without their content, and their size in bytes
  const [large, setLarge] = useState<Record<string, number>>({})
  // why the diff asked for did not come, or why the one on screen stopped following the worktree
  const [diffError, setDiffError] = useState<string | null>(null)
  const refused = useRef(0)
  // the view the patch on screen belongs to; empty while a new one is on its way
  const shown = useRef('')
  // the same, for drawing: the files on hand are another view's until this is the view asked for
  const [patchOf, setPatchOf] = useState('')
  const [loadingDiff, setLoadingDiff] = useState(true)
  const [comments, setComments] = useState<Comment[]>([])
  const onScreen = useRef(comments)
  onScreen.current = comments
  const [error, setError] = useState<string | null>(null)
  // The server is a process in someone's terminal; Ctrl-C there must not leave
  // a tab that looks live. Polls stay silent about a blip, the strip says so.
  const [offline, setOffline] = useState(false)

  // undefined is the server saying nothing changed since the last answer: keep what is here.
  // Asked for outright (not by the poll) after a failed write, the list is fetched whole,
  // since what is on screen may no longer be what the server last sent.
  const loadComments = useCallback((poll?: boolean) => {
    if (poll !== true) forget('/api/comments')
    return api.comments().then((c) => {
      if (!c) return
      const heard = news(onScreen.current, c)
      if (heard) say(heard)
      setComments(unchanged(c))
    }).catch(() => {})
  }, [say])
  // Only the very first load can fail into the error screen. Once a review is
  // on screen a dropped poll — a server restart, a sleeping laptop — must not
  // wipe it: the reviewer would lose their place and any open comment box.
  const everLoaded = useRef(false)
  const loadMeta = useCallback(
    () =>
      api
        .meta()
        .then((m) => {
          everLoaded.current = true
          if (m) setMeta(unchanged(m))
          setError(null)
          setOffline(false)
        })
        .catch((e) => {
          if (!everLoaded.current) setError(errorText(e))
          else setOffline(true)
        }),
    [],
  )

  useEffect(() => {
    loadMeta()
    loadComments()
  }, [loadMeta, loadComments])

  // `quiet` marks a poll rather than a first look: no skeleton over a review
  // already on screen, and a dropped request is the offline strip's business
  // rather than a toast every few seconds.
  // Only the newest ask may land. Switching views while a slow diff is on its
  // way, or a poll that set out before the switch, must not paint the old
  // view's patch over the new one.
  const asked = useRef(0)
  const loadDiff = useCallback(
    (quiet = false) => {
      const mine = ++asked.current
      // a first look at a view must get its patch even if this tab was last
      // shown it a while ago: the patch on screen is another view's
      if (!quiet) {
        setLoadingDiff(true)
        shown.current = ''
        forget(diffUrl(commit))
      }
      return api
        .diff(commit)
        .then((r) => {
          if (mine !== asked.current) return
          refused.current = 0
          setDiffError(null)
          if (!r) return
          shown.current = commit
          setPatch(r.patch)
          setPatchOf(commit)
          setLarge(unchanged(r.large ?? {}))
          // a poll that overtook a slow first look brought its patch, so it ends the wait too:
          // the look it overtook no longer can
          setLoadingDiff(false)
        })
        .catch((e) => {
          if (mine !== asked.current) return
          // one refused poll can be git caught mid-write; a second is a diff that no longer updates.
          // A poll nobody answered is the offline warning's to tell
          if (quiet && !(e instanceof Refused && ++refused.current > 1)) return
          // never another view's patch under this one's name
          if (!shown.current) setPatch('')
          setPatchOf(commit)
          setLoadingDiff(false)
          setDiffError(errorText(e))
        })
        .finally(() => {
          if (!quiet && mine === asked.current) setLoadingDiff(false)
        })
    },
    [commit],
  )

  useEffect(() => {
    loadDiff()
  }, [loadDiff])

  // Poll comments AND metadata: rounds marked by an agent, new commits and
  // branch changes all happen outside this tab. Every /api/meta costs several
  // git subprocesses, so a backgrounded tab stops asking and catches up the
  // moment it is looked at again — a review left open all afternoon should not
  // be running git twenty times a minute behind another window.
  useEffect(() => {
    // one round at a time: a slow server (a huge range, a busy disk) must not
    // collect a queue of identical polls behind the one still running
    let busy = false
    const refresh = () => {
      if (busy) return
      busy = true
      Promise.all([
        loadComments(true),
        loadMeta(),
        // The worktree moves while you read it — the author pushing a fix, or you
        // fixing a typo yourself, is the ordinary case here rather than the
        // exception. An unchanged patch comes back as a bodiless 304 and nothing
        // renders; a changed one repaints the files it touched and takes the tick
        // off the ones already read.
        loadDiff(true),
      ]).finally(() => (busy = false))
    }
    // Hidden does not mean asleep: some embedders report a tab hidden for its
    // whole life, and a review that silently stops updating is worse than the
    // git subprocesses it saves. Behind another window it drops to every 30s.
    let ticks = 0
    const t = setInterval(() => {
      if (!document.hidden || ++ticks % 10 === 0) refresh()
    }, 3000)
    const onShow = () => !document.hidden && refresh()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [loadComments, loadMeta, loadDiff])

  return { meta, patch, large, diffError, loadDiff, loadingDiff: loadingDiff || patchOf !== commit, comments, setComments, error, setError, offline, loadMeta, loadComments }
}
