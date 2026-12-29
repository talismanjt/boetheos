const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { inside } = require('./workspaces.cjs')

const exec = promisify(execFile)
const active = new Set()
const commitLimit = 60
const refLimit = 250
const pathLimit = 1_000
const stashLimit = 50
const refPattern = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,197}$/
const hashPattern = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/
const conflicts = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'])
const lockKey = (root) => process.platform === 'win32' ? root.toLowerCase() : root

function safeOutput(output) {
  return String(output ?? '')
    .replace(/(?:https?|ssh):\/\/[^\s<>]+/gi, '[remote URL]')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/gu, '')
    .trim().slice(0, 3000)
}

function git(cwd, args, timeout = 8_000) {
  const environment = { ...process.env }
  for (const key of Object.keys(environment)) {
    if (/^GIT_(?:DIR|COMMON_DIR|WORK_TREE|INDEX_FILE|CONFIG|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|PREFIX|CEILING_DIRECTORIES|DISCOVERY_ACROSS_FILESYSTEM|.*PATHSPECS)(?:$|_)/.test(key)) delete environment[key]
  }
  return exec('git', [
    '-c', 'core.fsmonitor=false',
    '-c', 'core.quotepath=false',
    '-c', 'submodule.recurse=false',
    '-c', 'core.editor=true',
    '-c', 'color.ui=false',
    ...args,
  ], {
    cwd, timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
    env: {
      ...environment,
      LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never',
      GIT_EDITOR: 'true', // Keep rebase --continue noninteractive even with a parent editor override.
      GIT_ALLOW_PROTOCOL: 'https:ssh:file', GIT_NO_REPLACE_OBJECTS: '1',
    },
  })
}

async function repository(workspacePath, projectPath) {
  const folder = await inside(workspacePath, projectPath)
  let root
  try {
    root = (await git(folder, ['rev-parse', '--show-toplevel'])).stdout.replace(/\r?\n$/, '')
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Install Git and add it to your PATH to use Git Workflow.')
    if (String(error.stderr).includes('not a git repository')) {
      throw new Error('This folder does not belong to a Git repository.')
    }
    throw new Error(safeOutput(error.stderr) || 'Could not open the Git repository.')
  }
  // Reject repositories found above an explicitly selected workspace boundary.
  return inside(workspacePath, root)
}

async function belongsToRepository(root, directory) {
  if (!directory) return false
  const outside = (dir) => {
    const relative = path.relative(root, dir)
    return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)
  }
  const folder = await fs.realpath(directory).catch(error => {
    if (outside(directory)) return null
    throw error
  })
  if (!folder || outside(folder)) return false
  const { stdout } = await git(folder, ['rev-parse', '--show-toplevel'])
  const serviceRoot = await fs.realpath(stdout.replace(/\r?\n$/, ''))
  return lockKey(serviceRoot) === lockKey(root)
}

async function repositoryMatcher(workspacePath, projectPath) {
  const root = await repository(workspacePath, projectPath)
  return (directory) => belongsToRepository(root, directory)
}

function splitRows(stdout, size) {
  const parts = stdout.split('\0')
  const rows = []
  for (let i = 0; i + size < parts.length; i += size) rows.push(parts.slice(i, i + size))
  return rows
}

async function gitOptional(root, args) {
  try {
    return (await git(root, args)).stdout.trim()
  } catch (error) {
    if ([1, 128].includes(error.code)) return ''
    throw error
  }
}

async function gitState(root) {
  const [status, head, headRef, index, stashLog, gitDir] = await Promise.all([
    git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all']),
    gitOptional(root, ['rev-parse', '--verify', 'HEAD']),
    gitOptional(root, ['symbolic-ref', '-q', 'HEAD']),
    git(root, ['diff', '--cached', '--raw', '--no-abbrev', '-z', '--no-ext-diff', '--no-textconv', '--']),
    git(root, ['stash', 'list', `-${stashLimit + 1}`, '-z', '--format=%gd%x00%H%x00%gs']),
    git(root, ['rev-parse', '--absolute-git-dir']),
  ])
  // --short can produce "heads/main" when a tag also has the name "main".
  const branch = headRef.replace(/^refs\/heads\//, '')
  const operationCandidates = [
    ['rebase', 'rebase-merge'], ['rebase', 'rebase-apply'], ['merge', 'MERGE_HEAD'],
    ['cherry-pick', 'CHERRY_PICK_HEAD'], ['revert', 'REVERT_HEAD'],
  ]
  const operations = await Promise.all(operationCandidates.map(async ([operation, marker]) => {
    try {
      await fs.access(path.join(gitDir.stdout.trimEnd(), marker))
      return operation
    } catch {
      return null
    }
  }))
  const operation = operations.find(Boolean) ?? null
  const parts = status.stdout.split('\0')
  const changes = []
  for (let i = 0; i < parts.length - 1; i += 1) {
    const item = parts[i]
    const code = item.slice(0, 2)
    const relativePath = item.slice(3)
    const original = /[RC]/.test(code) ? parts[++i] : null
    changes.push({ code, path: relativePath, original, conflict: conflicts.has(code) })
  }
  const revision = createHash('sha256')
    .update(JSON.stringify([head, branch, stashLog.stdout, operation, status.stdout, index.stdout])).digest('hex')
  const stashes = splitRows(stashLog.stdout, 3).map(([ref, hash, subject]) => ({ ref, hash, subject }))
  return {
    head: head || null, branch: branch || null, operation, changes, revision,
    stashes: stashes.slice(0, stashLimit), stashesTruncated: stashes.length > stashLimit,
  }
}

async function readRefs(root, kind, limit) {
  const namespace = kind === 'local' ? 'refs/heads' : 'refs/remotes'
  const { stdout } = await git(root, [
    'for-each-ref', '--sort=refname', `--count=${limit + 1}`,
    '--format=%(refname)%00%(objectname)%00%(symref)%00%(upstream:short)%00%(upstream:remotename)%00%(upstream:remoteref)',
    namespace,
  ])
  const refs = stdout.trimEnd().split('\n').filter(Boolean).map((row) => {
    const [ref, hash, symbolic, upstream, remote, remoteRef] = row.split('\0')
    return { ref, hash, name: ref.slice(namespace.length + 1), symbolic, upstream, remote, remoteRef }
  })
  return { refs: refs.filter((ref) => !ref.symbolic).slice(0, limit), truncated: refs.length > limit }
}

async function readTracking(root, branch) {
  if (!branch) return { upstream: null, remote: null, remoteRef: null }
  const { stdout } = await git(root, [
    'for-each-ref', '--format=%(refname)%00%(upstream:short)%00%(upstream:remotename)%00%(upstream:remoteref)',
    `refs/heads/${branch}`,
  ])
  const line = stdout.split('\n').find((row) => row.split('\0')[0] === `refs/heads/${branch}`)
  const [, upstream, remote, remoteRef] = line?.split('\0') ?? []
  return { upstream: upstream || null, remote: remote || null, remoteRef: remoteRef || null }
}

async function readDivergence(root) {
  const value = await gitOptional(root, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}', '--'])
  if (!value) return null
  const [ahead, behind] = value.split(/\s+/).map(Number)
  return { ahead, behind }
}

async function getGitTrackingStatus(workspacePath, projectPath) {
  try {
    const root = await repository(workspacePath, projectPath)
    const counts = await readDivergence(root)
    if (!counts) {
      return { status: 'unavailable', ahead: 0, behind: 0, message: 'No local upstream reference. Fetch updates from Git Workflow.' }
    }
    return { ...counts, status: counts.behind > 0 ? 'behind' : 'current' }
  } catch (error) {
    return { status: 'unavailable', ahead: 0, behind: 0, message: safeOutput(error.stderr || error.message) }
  }
}

async function getGitSnapshot(workspacePath, projectPath) {
  const root = await repository(workspacePath, projectPath)
  const state = await gitState(root)
  const [local, remote, tracking, remotes, history, divergence, author] = await Promise.all([
    readRefs(root, 'local', refLimit),
    readRefs(root, 'remote', refLimit),
    readTracking(root, state.branch),
    git(root, ['remote']),
    gitOptional(root, ['log', '--encoding=UTF-8', '--branches', '--remotes', '--topo-order', `-${commitLimit + 1}`, '-z', '--format=%H%x00%P%x00%h%x00%an%x00%aI%x00%s', ...(state.head ? ['HEAD'] : []), '--']),
    state.head ? readDivergence(root) : null,
    gitOptional(root, ['config', '--get', 'user.name']),
  ])
  // Unlike standard text fields, the terminating NUL is part of log's record encoding.
  const commits = splitRows(history, 6).map(([hash, parents, shortHash, author, date, subject]) => ({
    hash, parents: parents ? parents.split(' ') : [], shortHash, author, date, subject,
  }))
  const branchSlug = state.branch?.split('/').at(-1) ?? null
  const featureName = branchSlug && state.branch.includes('/')
    ? branchSlug.replace(/[-_]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase()) : null
  return {
    ...state, changes: state.changes.slice(0, pathLimit), changesTotal: state.changes.length,
    root, branchSlug, featureName, author: author || null,
    ...tracking, ahead: divergence?.ahead ?? null, behind: divergence?.behind ?? null, remotes: remotes.stdout.split('\n').filter(Boolean),
    branches: [...local.refs, ...remote.refs].map(({ ref, name, hash }) => ({ ref, name, hash })),
    branchesTruncated: local.truncated || remote.truncated,
    commits: commits.slice(0, commitLimit), historyTruncated: commits.length > commitLimit,
  }
}

function validText(text, maximum) {
  return typeof text === 'string' && text.trim().length > 0 && text.length <= maximum && !text.includes('\0')
}

async function configuredRemote(root, supplied) {
  if (!refPattern.test(supplied ?? '')) throw new Error('Choose a configured Git remote.')
  const { stdout } = await git(root, ['remote'])
  if (!stdout.split('\n').includes(supplied)) throw new Error('Choose a configured Git remote.')
  return supplied
}

function verifyTracking(tracking, chosenRemote, chosenRef) {
  if (tracking.remote !== chosenRemote || tracking.remoteRef !== chosenRef || !tracking.remoteRef?.startsWith('refs/heads/')) {
    throw new Error('This branch is tracking a different remote branch. Refresh and review its upstream.')
  }
  return tracking.remoteRef
}

async function exactRef(root, ref, hash, namespace) {
  if (!hashPattern.test(hash ?? '') || typeof ref !== 'string' || !ref.startsWith(namespace)) {
    throw new Error('Choose a Git branch from the current repository.')
  }
  const actual = await gitOptional(root, ['show-ref', '--verify', '--hash', '--', ref])
  if (actual !== hash) throw new Error('The selected reference moved. Refresh and review the new commit.')
  return actual
}

async function actionArgs(root, state, request) {
  const { action, ref, target, remote, message, files, includeUntracked } = request
  if (['rebase-continue', 'rebase-abort'].includes(action)) {
    if (state.operation !== 'rebase') throw new Error('There is no rebase in progress.')
    return ['rebase', action === 'rebase-continue' ? '--continue' : '--abort']
  }
  if (state.operation && !['stage', 'fetch'].includes(action)) {
    throw new Error('Complete or abort the Git operation already in progress.')
  }
  if (state.changes.some((change) => change.conflict) && !['stage', 'fetch'].includes(action)) {
    throw new Error('Resolve the conflicting files and stage the resolutions first.')
  }
  if (['switch', 'pull', 'rebase', 'stash-apply', 'stash-pop'].includes(action) && state.changes.length) {
    throw new Error('Commit or stash the working tree changes before this action.')
  }
  if (['publish', 'push', 'pull', 'rebase'].includes(action) && !state.branch) {
    throw new Error('Switch to a local branch before this action.')
  }
  const tracking = ['pull', 'push', 'publish'].includes(action) ? await readTracking(root, state.branch) : {}
  switch (action) {
    case 'fetch':
      return ['fetch', '--no-recurse-submodules', '--', await configuredRemote(root, remote)]
    case 'pull':
      await configuredRemote(root, remote)
      return ['pull', '--ff-only', '--no-rebase', '--no-squash', '--no-autostash', '--no-recurse-submodules', '--', remote, verifyTracking(tracking, remote, ref)]
    case 'push':
    case 'publish': {
      await configuredRemote(root, remote)
      if (action === 'publish' && tracking.upstream) throw new Error('This branch already has an upstream. Use Push.')
      const branchRef = `refs/heads/${state.branch}`
      const destination = action === 'publish' ? branchRef : verifyTracking(tracking, remote, ref)
      return [
        '-c', `remote.${remote}.mirror=false`, 'push', '--no-follow-tags', '--recurse-submodules=no',
        ...(action === 'publish' ? ['--set-upstream'] : []), '--', remote, `${branchRef}:${destination}`,
      ]
    }
    case 'rebase': {
      if (typeof ref !== 'string' || !/^refs\/(heads|remotes)\//.test(ref) || ref === `refs/heads/${state.branch}`) {
        throw new Error('Choose a different base branch.')
      }
      return ['rebase', '--no-autostash', '--no-update-refs', await exactRef(root, ref, target, 'refs/')]
    }
    case 'switch':
      await exactRef(root, ref, target, 'refs/heads/')
      if (ref.startsWith('refs/heads/-')) throw new Error('Choose a local branch without a leading dash.')
      return ['switch', '--no-guess', '--no-overwrite-ignore', '--', ref.slice('refs/heads/'.length)]
    case 'create-branch':
      if (!state.head) throw new Error('Create an initial commit before starting a feature branch.')
      if (!refPattern.test(ref ?? '')) throw new Error('Use a branch name like feat/workspace-tools.')
      await git(root, ['check-ref-format', `refs/heads/${ref}`]).catch(() => {
        throw new Error('Enter a valid Git branch name.')
      })
      return ['switch', '--no-track', '-c', ref, state.head]
    case 'stash':
      if (!state.changes.length) throw new Error('There are no changes to stash.')
      if (message && !validText(message, 300)) throw new Error('Use a stash message of up to 300 characters.')
      if (includeUntracked !== true && !state.changes.some(({ code }) => code !== '??')) {
        throw new Error('Select Include untracked files to stash these changes.')
      }
      return ['stash', 'push', ...(includeUntracked === true ? ['--include-untracked'] : []), ...(message ? ['-m', message.trim()] : [])]
    case 'stash-apply':
    case 'stash-pop': {
      if (typeof target !== 'string' || !hashPattern.test(target)) throw new Error('Select a saved stash.')
      const selected = state.stashes.find((stash) => stash.hash === target &&
        (stash.ref === ref || (action === 'stash-apply' && ref === undefined)))
      if (!selected) throw new Error('That stash is no longer at the selected position. Refresh and choose it again.')
      return action === 'stash-pop'
        ? ['stash', 'pop', '--index', '--', selected.ref]
        : ['stash', 'apply', '--index', '--', selected.hash]
    }
    case 'stage':
    case 'unstage': {
      const valid = new Map(state.changes.map((change) => [change.path, change]))
      if (!Array.isArray(files) || !files.length || files.length > 200 || files.some((file) => !valid.has(file))) {
        throw new Error('Select up to 200 existing changed files.')
      }
      const paths = [...new Set(files.flatMap((name) => [name, valid.get(name).original].filter(Boolean)))]
      if (action === 'stage') return ['--literal-pathspecs', 'add', '--', ...paths]
      if (!state.head) return ['--literal-pathspecs', 'rm', '--cached', '--', ...paths]
      return ['--literal-pathspecs', 'restore', '--staged', '--', ...paths]
    }
    case 'commit':
      if (!state.branch) throw new Error('Switch to a branch before committing.')
      if (!validText(message, 1000)) throw new Error('Enter a commit message of up to 1,000 characters.')
      if (!state.changes.some(({ code }) => !['?', ' '].includes(code[0]))) throw new Error('Stage changes before committing.')
      return ['commit', '-m', message.trim()]
    default:
      throw new Error('This Git action is unavailable.')
  }
}

function actionError(error) {
  if (error.killed) return new Error('The Git command timed out. Refresh to inspect the repository before retrying.')
  if (error.stderr || error.stdout) {
    return new Error(safeOutput([error.stderr, error.stdout].filter(Boolean).join('\n')) || 'The Git command failed.')
  }
  return error
}

async function gitActionOutput(root, args) {
  const { stdout, stderr } = await git(root, args, 60_000)
  return { output: safeOutput([stdout, stderr].filter(Boolean).join('\n')) }
}

async function checkWorktrees(root, ref) {
  // NUL delimiters prevent a path or lock reason from looking like a branch.
  const { stdout } = await git(root, ['worktree', 'list', '--porcelain', '-z'])
  if (stdout.split('\0').includes(`branch ${ref}`)) {
    throw new Error('This branch is already checked out in another worktree. Choose a different branch.')
  }
}

async function runGitAction(workspacePath, projectPath, request, switchServices) {
  if (!request || typeof request !== 'object') throw new Error('Choose a Git action.')
  const root = await repository(workspacePath, projectPath)
  const key = lockKey(root)
  if (active.has(key)) throw new Error('Another Boetheos Git action is already running for this repository.')
  active.add(key)
  try {
    const state = await gitState(root)
    if (request.revision !== state.revision) throw new Error('Repository state changed. Refresh and review before retrying.')
    const args = await actionArgs(root, state, request)
    if (request.action !== 'switch') return await gitActionOutput(root, args)
    if (state.branch && request.ref === `refs/heads/${state.branch}`) return { output: `Already on ${state.branch}.` }
    try {
      await checkWorktrees(root, request.ref)
      const belongs = (directory) => belongsToRepository(root, directory)
      async function checkout(folder = root) {
        if (lockKey(await repository(workspacePath, folder)) !== key) throw new Error('The working tree moved.')
        return gitState(root)
      }
      async function verifyTarget() {
        const after = await checkout()
        if (!after.branch || `refs/heads/${after.branch}` !== request.ref || after.head !== request.target ||
            after.operation || after.changes.length) {
          throw new Error('Could not verify the selected branch, commit and clean working tree. Review the checkout.')
        }
      }
      async function apply() {
        // Service shutdown takes time. Check again for changes made outside Boetheos.
        const current = await checkout(projectPath)
        if (state.revision !== current.revision) throw new Error('Repository state changed during shutdown. Refresh and review before retrying.')
        await checkWorktrees(root, request.ref)
        const result = await gitActionOutput(root, await actionArgs(root, current, request)).catch(error => {
          throw actionError(error)
        })
        await verifyTarget()
        return result
      }
      // A failed shutdown never calls apply. Give the lifecycle the same
      // original-checkout proof for that case and for a rejected Git command.
      apply.verifyOriginal = async () => (await checkout(projectPath)).revision === state.revision
      apply.verifyTarget = verifyTarget
      return await (switchServices ? switchServices(belongs, apply) : apply())
    } catch (error) {
      const branch = await git(root, ['symbolic-ref', '-q', 'HEAD'])
        .then(({ stdout }) => stdout.trim().replace(/^refs\/heads\//, ''), failure => failure.code === 1 ? 'detached HEAD' : 'unknown')
      const current = `\nCurrent checkout: ${branch}.`
      throw new Error(actionError(error).message + current, { cause: error })
    }
  } catch (error) {
    throw actionError(error)
  } finally {
    active.delete(key)
  }
}

module.exports = { getGitSnapshot, getGitTrackingStatus, repositoryMatcher, runGitAction }
