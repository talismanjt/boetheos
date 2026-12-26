export type Favorite = { serviceId?: number; command: string }
const key = (root: string) => `boetho.shortcuts:${root}`
const recent = new Map<string, Favorite[]>()
const argumentsByCommand = new Map<string, string>()

export function pinnedArguments(root: string, id: number | undefined, command: string) {
  return argumentsByCommand.get(JSON.stringify([root, id, command])) ?? ''
}

export function savePinnedArguments(root: string, id: number | undefined, command: string, args: string) {
  const slot = JSON.stringify([root, id, command])
  if (args) argumentsByCommand.set(slot, args)
  else argumentsByCommand.delete(slot)
}

export function rememberCommand(root: string, item: Favorite) {
  const others = recentCommands(root).filter(entry => entry.serviceId !== item.serviceId || entry.command !== item.command)
  recent.set(root, [item, ...others].slice(0, 3))
}

export function recentCommands(root: string) {
  return recent.get(root) ?? []
}

export function loadFavorites(root: string): Favorite[] {
  try {
    const items: Favorite[] = JSON.parse(localStorage.getItem(key(root)) ?? '[]')
    return items.filter(item => typeof item?.command === 'string' && item.command.length < 256 &&
      (item.serviceId === undefined || Number.isInteger(item.serviceId))).slice(0, 12)
  } catch { return [] }
}

export function saveFavorites(root: string, items: Favorite[]) {
  localStorage.setItem(key(root), JSON.stringify(items.slice(0, 12)))
}

export const editors = { code: 'Visual Studio Code', cursor: 'Cursor', codium: 'VSCodium' }
export function preferredEditor(): keyof typeof editors {
  const editor = localStorage.getItem('boetho.editor')
  return editor === 'cursor' || editor === 'codium' ? editor : 'code'
}
