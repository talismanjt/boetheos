import type { Application, Desktop } from './model'

export type EnvironmentVariable = { key: string; value: string }

type Entry = EnvironmentVariable & {
  line: number
  prefix: string
  between: string
  suffix: string
}

type Line = { text: string; ending: string }

export type EnvironmentDocument = {
  lines: Line[]
  entries: Entry[]
  protectedEntries: number
  bom: string
  ending: string
}

export type EnvironmentEdits = Record<number, EnvironmentVariable | null>

function splitLines(source: string): Line[] {
  const parts = source.split(/(\r\n|\n|\r)/)
  const lines: Line[] = []
  for (let index = 0; index < parts.length; index += 2) {
    lines.push({ text: parts[index], ending: parts[index + 1] ?? '' })
  }
  return lines
}

function closingQuote(value: string, quote: string, start: number) {
  for (let index = start; index < value.length; index++) {
    if (value[index] === '\\') index++
    else if (value[index] === quote) return index
  }
  return -1
}

const assignment = /^([ \t]*(?:export[ \t]+)?)([\w.-]+)([ \t]*=)([ \t]*)(.*)$/
const commentTail = /^[ \t]*(?:#.*)?$/

function parseEntry(text: string, line: number): Entry | { quote: string } | undefined {
  const match = assignment.exec(text)
  if (!match) return undefined
  const [, prefix, key, equals, padding, rest] = match
  const between = equals + padding
  const quote = rest[0]
  if (quote === '"' || quote === "'") {
    const end = closingQuote(rest, quote, 1)
    if (end < 0) return { quote }
    const suffix = rest.slice(end + 1)
    if (!commentTail.test(suffix)) return undefined
    return { line, prefix, key, between, value: rest.slice(0, end + 1), suffix }
  }

  if (rest.startsWith('#')) return { line, prefix, key, between: equals, value: '', suffix: padding + rest }
  const hash = rest.indexOf('#')
  // Dotenv readers differ on adjacent inline comments. Keep ambiguous assignments in text view.
  if (hash > 0 && !/[ \t]/.test(rest[hash - 1])) return undefined
  const content = hash < 0 ? rest : rest.slice(0, hash)
  const value = content.trimEnd()
  if (/['"`]/.test(value) || /\\$/.test(value)) return undefined
  return { line, prefix, key, between, value, suffix: rest.slice(value.length) }
}

export function parseEnvironment(source: string): EnvironmentDocument {
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : ''
  const lines = splitLines(source.slice(bom.length))
  const entries: Entry[] = []
  let protectedEntries = 0
  let openQuote = ''
  let continued = false
  lines.forEach(({ text }, index) => {
    if (openQuote) {
      if (closingQuote(text, openQuote, 0) >= 0) openQuote = ''
      return
    }
    if (continued) {
      continued = /\\$/.test(text)
      return
    }
    if (!text.trim() || /^\s*#/.test(text)) return
    const entry = parseEntry(text, index)
    if (entry && 'key' in entry) entries.push(entry)
    else {
      protectedEntries++
      openQuote = entry?.quote ?? ''
      continued = !openQuote && /\\$/.test(text)
    }
  })
  return { lines, entries, protectedEntries, bom, ending: lines.find((line) => line.ending)?.ending || '\n' }
}

export function validEnvironmentVariable({ key, value }: EnvironmentVariable) {
  if (!/^[\w.-]+$/.test(key) || /[\r\n]/.test(value)) return false
  const entry = parseEntry(key + '=' + value, 0)
  return Boolean(entry && 'key' in entry && entry.value === value)
}

export function environmentSource(
  document: EnvironmentDocument,
  edits: EnvironmentEdits,
  additions: EnvironmentVariable[],
) {
  const lines = [...document.lines]
  const removed = new Set<number>()
  for (const entry of document.entries) {
    const edit = edits[entry.line]
    if (edit === undefined || (edit?.key === entry.key && edit.value === entry.value)) continue
    if (edit === null) {
      const comment = entry.suffix.trimStart()
      if (comment.startsWith('#')) {
        const indentation = entry.prefix.match(/^[ \t]*/)?.[0] ?? ''
        lines[entry.line] = { ...lines[entry.line], text: indentation + comment }
      }
      else removed.add(entry.line)
      continue
    }
    const suffix = entry.suffix.startsWith('#') && edit.value ? ' ' + entry.suffix : entry.suffix
    lines[entry.line] = {
      ...lines[entry.line],
      text: entry.prefix + edit.key + entry.between + edit.value + suffix,
    }
  }
  let source = lines.filter((_, index) => !removed.has(index)).map(({ text, ending }) => text + ending).join('')
  if (additions.length > 0) {
    const finalEnding = /(?:\r\n|\r|\n)$/.test(source)
    if (source && !finalEnding) source += document.ending
    source += additions.map(({ key, value }) => key + '=' + value).join(document.ending)
    if (finalEnding) source += document.ending
  }
  return document.bom + source
}

export function mergeEnvironmentSuggestions(
  source: string,
  suggestions: EnvironmentVariable[],
  choices: Record<string, 'current' | 'suggested'> = {},
) {
  const document = parseEnvironment(source)
  const edits: EnvironmentEdits = {}
  const additions: EnvironmentVariable[] = []
  const conflicts: Array<{ key: string; current: string[]; suggested: string }> = []

  for (const suggestion of suggestions) {
    const matches = document.entries.filter((entry) => entry.key === suggestion.key)
    if (!matches.length) {
      additions.push(suggestion)
      continue
    }
    if (matches.every((entry) => entry.value === suggestion.value) || choices[suggestion.key] === 'current') continue
    if (choices[suggestion.key] === 'suggested') {
      for (const entry of matches) edits[entry.line] = { key: entry.key, value: suggestion.value }
      continue
    }
    conflicts.push({ key: suggestion.key, current: matches.map((entry) => entry.value), suggested: suggestion.value })
  }

  return {
    content: environmentSource(document, edits, additions),
    conflicts,
  }
}

export function textareaSource(source: string, input: string) {
  const oldLines = splitLines(source)
  const newLines = input.split('\n')
  const fallback = oldLines.find(({ ending }) => ending)?.ending || '\n'
  let prefix = 0
  while (prefix < newLines.length && oldLines[prefix]?.text === newLines[prefix]) prefix++
  let suffix = 0
  while (suffix < newLines.length - prefix && suffix < oldLines.length - prefix
      && oldLines.at(-1 - suffix)?.text === newLines.at(-1 - suffix)) suffix++
  return newLines.map((text, index) => {
    if (index === newLines.length - 1) return text
    const originalIndex = index >= newLines.length - suffix
      ? oldLines.length - (newLines.length - index)
      : index < oldLines.length - suffix ? index : -1
    return text + (oldLines[originalIndex]?.ending || fallback)
  }).join('')
}

type SetupTargets = {
  laravel: boolean
  app?: number
  site?: number
  frontend?: number
  api?: number
  reverb?: number
}

export async function setupProjects(
  root: string, applications: Application[], siteId: number | undefined,
  desktop: Pick<Desktop, 'validateProject' | 'detectProjectFramework' | 'reviewNextDev'>,
) {
  // Several catalog rows (including aliases) can represent one physical file.
  const paths = new Map<string, string>()
  for (const path of new Set([root, ...applications.map(app => app.path)])) {
    paths.set(path, await desktop.validateProject(root, path).catch(() => path))
  }
  const services = applications.map(app => ({ ...app, path: paths.get(app.path)! }))
  const site = services.find(app => app.id === siteId)
  const backends = services.filter(app => app.port && app.command === `php artisan serve --host=127.0.0.1 --port=${app.port}`)
  let frontend: number | undefined
  if (site?.port && !site.command.includes('--experimental-https')) {
    const vite = /^(?:npm run (?:dev|start) --|(?:pnpm|yarn|bun) run (?:dev|start)) --port (\d+) --strictPort$/.exec(site.command)
    const next = vite ? null : await desktop.reviewNextDev(root, site.path, site.command, site.port).catch(() => null)
    if (Number(vite?.[1]) === site.port || next?.port === site.port) frontend = site.port
  }
  const projects = []
  for (const folder of new Set(paths.values())) {
    const laravel = await desktop.detectProjectFramework(root, folder).catch(() => null) === 'laravel'
    const local = backends.filter(app => app.path === folder)
    const reverb = services.filter(app => app.path === folder && app.port &&
      app.command === `php artisan reverb:start --host=127.0.0.1 --port=${app.port}`)
    const targets: SetupTargets = {
      laravel,
      app: laravel && local.length === 1 ? local[0].port! : undefined,
      reverb: laravel && reverb.length === 1 ? reverb[0].port! : undefined,
      site: folder === site?.path ? frontend : undefined,
      frontend: laravel && backends.length === 1 && local.length ? frontend : undefined,
    }
    projects.push({ folder, targets })
  }
  const web = projects.find(project => project.targets.site)
  if (web && backends.length === 1) web.targets.api = projects.find(project => project.targets.app)?.targets.app
  return projects
}
