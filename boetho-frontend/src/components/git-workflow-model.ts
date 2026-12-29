export type GitBranch = { ref: string; name: string; hash: string }

export type GitCommit = {
  hash: string
  parents: string[]
  shortHash: string
  author: string
  date: string
  subject: string
}

export type GitSnapshot = {
  revision: string
  head: string | null
  root: string
  branch: string | null
  branchSlug: string | null
  featureName: string | null
  author: string | null
  upstream: string | null
  remote: string | null
  remoteRef: string | null
  remotes: string[]
  operation: 'rebase' | 'merge' | 'revert' | 'cherry-pick' | null
  ahead: number | null
  behind: number | null
  branches: GitBranch[]
  branchesTruncated: boolean
  changes: Array<{ code: string; path: string; original: string | null; conflict: boolean }>
  changesTotal: number
  commits: GitCommit[]
  historyTruncated: boolean
  stashes: Array<{ ref: string; hash: string; subject: string }>
  stashesTruncated: boolean
}

type GitAction =
  | { action: 'fetch' | 'publish'; remote: string }
  | { action: 'push' | 'pull'; remote: string; ref: string }
  | { action: 'rebase'; ref: string; target: string }
  | { action: 'switch'; ref: string; target: string; expectedIds: number[]; pages: string[]; migrationRevision?: string }
  | { action: 'create-branch'; ref: string }
  | { action: 'commit'; message: string }
  | { action: 'stash'; message: string; includeUntracked: boolean }
  | { action: 'stash-apply' | 'stash-pop'; ref: string; target: string }
  | { action: 'stage' | 'unstage'; files: string[] }
  | { action: 'rebase-continue' | 'rebase-abort' }

export type GitActionRequest = GitAction & { revision: string }
export type { GitAction }

const laneWidth = 14
const rowHeight = 64
const columnWidth = 168
const maxLanes = 24

export type GitOrientation = 'vertical' | 'horizontal'

export function layoutHistory(commits: GitCommit[], orientation: GitOrientation = 'vertical') {
  const positions = new Map<string, { x: number; y: number; lane: number }>()
  const lanes: Array<string | undefined> = []
  const visible = new Set(commits.map(({ hash }) => hash))
  let overflow = false

  const horizontal = orientation === 'horizontal'
  const step = horizontal ? columnWidth : rowHeight
  function point(lane: number, position: number) {
    return horizontal ? `${position},${lane}` : `${lane},${position}`
  }

  commits.forEach(({ hash, parents }, row) => {
    let lane = lanes.indexOf(hash)
    if (lane < 0) lane = lanes.indexOf(undefined)
    if (lane < 0) lane = lanes.length
    positions.set(hash, { x: laneWidth * lane + 13, y: step * row + step / 2, lane })
    lanes[lane] = undefined
    for (const parent of parents) {
      if (!visible.has(parent) || lanes.includes(parent)) continue
      const empty = lanes.indexOf(undefined)
      lanes[empty >= 0 ? empty : lanes.length] = parent
    }
    overflow ||= lane >= maxLanes
  })

  const links = commits.flatMap(({ hash, parents }) => {
    const from = positions.get(hash)
    if (!from || from.lane >= maxLanes) return []
    return parents.flatMap((parent) => {
      const to = positions.get(parent)
      if (!to || to.lane >= maxLanes) return []
      const turn = Math.min(from.y + step / 2, (from.y + to.y) / 2)
      const d = `M${point(from.x, from.y)} L${point(from.x, turn - 8)} Q${point(from.x, turn)} ${point((from.x + to.x) / 2, turn)} T${point(to.x, turn + 8)} L${point(to.x, to.y)}`
      return [{ key: `${hash}:${parent}`, d, lane: to.lane }]
    })
  })
  const nodes = commits.flatMap(({ hash, parents }) => {
    const point = positions.get(hash)
    if (!point || point.lane >= maxLanes) return []
    const { x, y, lane } = point
    return [{ hash, x: horizontal ? y : x, y: horizontal ? x : y, lane, merge: parents.length > 1 }]
  })
  const across = Math.max(32, ...nodes.map(({ x, y }) => (horizontal ? y : x) + 13))
  const along = commits.length * step
  return { links, nodes, width: horizontal ? along : across, height: horizontal ? across : along, step, overflow }
}
