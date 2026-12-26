const { firstFile } = require('./discovery.cjs')

// Build links ourselves. Neither a CLI-supplied URL nor a renderer request may
// introduce credentials, arbitrary paths, redirects, queries or fragments.
const repositoryName = '[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_.-]{1,100}'
const remotePattern = new RegExp(`^(?:https://github\\.com/|git@github\\.com:|ssh://git@github\\.com/)(${repositoryName})$`)
const linkPattern = new RegExp(`^https://github\\.com/(${repositoryName})/(?:pull|actions/runs)/[1-9][0-9]{0,18}$`)

function githubLink(url) {
  return typeof url === 'string' && linkPattern.test(url) && !/\/\.{1,2}\//.test(url)
}

function status(value, allowed) {
  return allowed.includes(value) ? value.replaceAll('_', ' ').toLowerCase() : 'unknown'
}

async function github(run) {
  const branch = (await run('git', ['symbolic-ref', '--short', 'HEAD'])).trim()
  const remote = (await run('git', ['remote', 'get-url', 'origin'])).trim().replace(/\.git$/, '')
  const repo = remotePattern.exec(remote)?.[1]
  if (!repo || /\/\.{1,2}$/.test(repo)) {
    throw new Error('Set origin to a GitHub.com SSH or HTTPS repository without embedded credentials.')
  }
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9_./-]{0,197}$/.test(branch)) {
    throw new Error('Switch to a named branch using letters, numbers, dots, slashes, underscores or hyphens.')
  }

  const target = ['--repo', `github.com/${repo}`]
  const prs = parse(await run('gh', ['pr', 'list', ...target, `--head=${branch}`, '--state', 'all',
    '--limit', '1', '--json', 'number,state,isDraft']))
  const runs = parse(await run('gh', ['run', 'list', ...target, `--branch=${branch}`,
    '--limit', '5', '--json', 'databaseId,status,conclusion']))
  if (!Array.isArray(prs) || !Array.isArray(runs)) throw invalidSummary()
  const links = []
  const lines = []
  const pr = prs[0]
  if (pr) {
    if (!Number.isSafeInteger(pr.number) || pr.number < 1) throw invalidSummary()
    const label = `PR #${pr.number}`
    const state = pr.isDraft === true && pr.state === 'OPEN' ? 'draft' : status(pr.state, ['OPEN', 'CLOSED', 'MERGED'])
    lines.push(`${label} · ${state}`)
    links.push({ label, url: `https://github.com/${repo}/pull/${pr.number}` })
  } else {
    lines.push('No pull request for this branch.')
  }
  if (!runs.length) lines.push('No CI runs for this branch.')
  for (const item of runs.slice(0, 5)) {
    const id = item?.databaseId
    if (!Number.isSafeInteger(id) || id < 1) throw invalidSummary()
    const label = `CI #${id}`
    const result = status(item.conclusion || item.status, [
      'success', 'failure', 'cancelled', 'action_required', 'skipped', 'timed_out', 'neutral', 'stale',
      'startup_failure', 'completed', 'in_progress', 'queued', 'requested', 'waiting', 'pending',
    ])
    lines.push(`${label} · ${result}`)
    links.push({ label, url: `https://github.com/${repo}/actions/runs/${id}` })
  }
  return { text: lines.join('\n'), links }
}

function invalidSummary() {
  return new Error('Unexpected tool response. Check the CLI version and retry.')
}

function parse(text) {
  try {
    return JSON.parse(text)
  } catch {
    throw invalidSummary()
  }
}

function port(value) {
  return Number.isInteger(value) && value >= 1 && value <= 65535
}

async function compose(folder, run) {
  const file = await firstFile(folder, ['compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml'])
  if (!file) throw new Error('Select a folder containing a regular compose.yaml or docker-compose.yml file.')
  const output = (await run('docker', ['compose', '-f', file, 'ps', '--all', '--format', 'json'])).trim()
  // Compose v2 emits either a JSON array or one JSON object per line.
  const items = output.startsWith('[') ? parse(output) : output.split(/\r?\n/).filter(Boolean).map(parse)
  const lines = items.slice(0, 50).map((item) => {
    if (!item || typeof item.Service !== 'string') throw invalidSummary()
    const name = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/.test(item.Service) ? item.Service : 'Service'
    const state = status(item.State, ['created', 'running', 'paused', 'restarting', 'removing', 'exited', 'dead'])
    const health = item.Health ? status(item.Health, ['starting', 'healthy', 'unhealthy']) : ''
    const publishers = Array.isArray(item.Publishers) ? item.Publishers : []
    const ports = publishers.slice(0, 10).filter((p) => port(p?.PublishedPort) && port(p.TargetPort))
      .map((p) => `${p.PublishedPort}→${p.TargetPort}`)
    return [name, state, health, ...new Set(ports)].filter(Boolean).join(' · ')
  })
  if (items.length > 50) lines.push('Showing the first 50 containers.')
  return { text: lines.join('\n') || 'No Compose containers in this project.' }
}

module.exports = { github, githubLink, compose, port }
