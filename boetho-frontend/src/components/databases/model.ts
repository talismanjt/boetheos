import type { ReadPage, TablePage, TableRef } from '../../workbench-model'

export const engines = { pgsql: 'PostgreSQL', sqlite: 'SQLite', mysql: 'MySQL' }

export function databaseError(reason: unknown) {
  return reason instanceof Error
    ? reason.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
    : 'Database operation failed. Check the target and permissions.'
}

export function tableKey(table: TableRef) {
  return JSON.stringify([table.schema, table.name])
}

export function tableName(table: TableRef) {
  return [table.schema, table.name].filter(Boolean).join('.')
}

export type Filter = NonNullable<ReadPage['filters']>[number]
export type Column = TablePage['columns'][number]
export type Relation = TablePage['relations'][number]
export type View = 'Data' | 'Structure' | 'Relationships'
export type Frame = {
  query: ReadPage
  view: View
  cursors: (string | undefined)[]
}
export type Tab = Frame & { id: number; history: Frame[] }

export const operators = {
  eq: '=', lt: '<', gt: '>', contains: 'contains', null: 'is NULL', notNull: 'is not NULL',
}

export function columnKind(type: string) {
  if (/^(tinyint\(1\)|bool(ean)?)$/i.test(type)) return 'boolean'
  if (/^(small|medium|big|tiny)?(int(eger|[248])?|serial|real|double|float[48]?|decimal|numeric)(\b|\()/i.test(type)) return 'number'
  if (/^date$/i.test(type)) return 'date'
  if (/^(var)?char|text|string|clob/i.test(type)) return 'text'
  return 'other'
}

// Mirror the adapter's exclusions so sort/filter controls don't offer unavailable fields.
export function restricted(column: Column) {
  return /password|passwd|passphrase|pwd|secret|token|(?:api|private|access|auth|signing|encryption)[_ -]?key|credential|authorization|cookie|session[_ -]?(id|key)|recovery[_ -]?codes?|^(?:pass|pin|otp|cvv)$/i.test(column.name)
    || /^(?:(?:tiny|medium|long)?blob|bytea|(?:var)?binary|bit|geometry|point|linestring|polygon|multi\w+|geomcollection|geometrycollection)\b/i.test(column.type)
}

export function linkedQuery(page: TablePage, row: (string | null)[], relation: Relation): ReadPage | undefined {
  const filters: Filter[] = []
  for (const [index, name] of relation.columns.entries()) {
    const value = row[page.columns.findIndex(column => column.name === name)]
    if (value == null || !relation.targetColumns[index] || unavailable(value) || value.endsWith('…') || value.length > 4096) return
    filters.push({ column: relation.targetColumns[index], op: 'eq', value })
  }
  if (filters.length && filters.length <= 16) return { table: relation.target, filters }
}

export function unavailable(value: string) {
  return value === '[masked]' || value === '[binary]'
}
