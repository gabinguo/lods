export interface Dir {
  path: string
  name: string
  dirs: Dir[]
  files: string[]
}

/** paths as folders, everything in the order it was given */
export function buildTree(paths: string[]): Dir {
  const root: Dir = { path: '', name: '', dirs: [], files: [] }
  const byPath = new Map([['', root]])
  const dirAt = (path: string): Dir => {
    const known = byPath.get(path)
    if (known) return known
    const cut = path.lastIndexOf('/')
    const dir: Dir = { path, name: path.slice(cut + 1), dirs: [], files: [] }
    byPath.set(path, dir)
    dirAt(path.slice(0, Math.max(0, cut))).dirs.push(dir)
    return dir
  }
  for (const p of paths) dirAt(p.slice(0, Math.max(0, p.lastIndexOf('/')))).files.push(p)
  return root
}

/** a folder that only holds a folder is one row with it, the way an editor draws it */
export function joinOnly(dir: Dir): Dir {
  let d = dir
  let name = d.name
  while (!d.files.length && d.dirs.length === 1) {
    d = d.dirs[0]
    name += `/${d.name}`
  }
  return { ...d, name }
}

export const countFiles = (d: Dir): number => d.dirs.reduce((n, x) => n + countFiles(x), d.files.length)
