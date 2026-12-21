const assert = require('node:assert/strict')
const { test } = require('node:test')
const {
  environmentSource, mergeEnvironmentSuggestions, parseEnvironment, textareaSource, validEnvironmentVariable,
} = require('../../src/environment-form.ts')
const { databaseSuggestions } = require('../../src/database-presets.ts')
const { commandWithPort, sameDiscovery } = require('../../src/workspace-view.ts')

test('environment form round-trips BOM, mixed endings, comments, quoting, and opaque multiline values', () => {
  const source = '\uFEFF# file\r\n  export APP_NAME = "hello # world"  # note\nSECRET="first\r\nHIDDEN=not-an-entry\nlast"\r\nEMPTY= # optional\rCUSTOM=unquoted#opaque'
  const document = parseEnvironment(source)
  assert.deepEqual(document.entries.map(({ key, value }) => [key, value]), [
    ['APP_NAME', '"hello # world"'],
    ['EMPTY', ''],
  ])
  assert.equal(document.protectedEntries, 2)
  assert.equal(environmentSource(document, {}, []), source)
  const edited = environmentSource(document, {
    [document.entries[0].line]: { key: 'APP_TITLE', value: "'another # title'" },
    [document.entries[1].line]: { key: 'EMPTY', value: 'filled' },
  }, [{ key: 'PORT', value: '4321' }])
  assert.equal(edited, '\uFEFF# file\r\n  export APP_TITLE = \'another # title\'  # note\nSECRET="first\r\nHIDDEN=not-an-entry\nlast"\r\nEMPTY=filled # optional\rCUSTOM=unquoted#opaque\r\nPORT=4321')
})

test('deleting a variable preserves its inline comment and exporting syntax is removed', () => {
  const document = parseEnvironment('  export TOKEN=\'value\'   # keep this note\r\nOTHER=yes\r\n')
  assert.equal(environmentSource(document, { 0: null }, []), '  # keep this note\r\nOTHER=yes\r\n')
})

test('switching to textarea preserves original line endings and applies deliberate source edits', () => {
  const source = '\uFEFFA=x\r\nB=y\rC=z\nD=q'
  assert.equal(textareaSource(source, '\uFEFFA=x\nB=y\nC=z\nD=q'), source)
  assert.equal(textareaSource(source, '\uFEFFA=x\nB=Y\nC=z\nD=q'), '\uFEFFA=x\r\nB=Y\rC=z\nD=q')
})

test('form can edit empty and quoted values while requiring text view for ambiguous input', () => {
  assert.equal(validEnvironmentVariable({ key: 'EMPTY', value: '' }), true)
  assert.equal(validEnvironmentVariable({ key: 'APP_NAME', value: '"a # value"' }), true)
  assert.equal(validEnvironmentVariable({ key: 'APP_NAME', value: 'a # value' }), false)
  assert.equal(validEnvironmentVariable({ key: 'APP_NAME', value: 'a\nb' }), false)
  assert.equal(validEnvironmentVariable({ key: 'PORT NUM', value: '4300' }), false)
})

test('database suggestions preserve comments, add missing variables, and require explicit conflict choices', () => {
  const source = '# keep this note\r\nDB_CONNECTION=mysql\r\nDB_HOST=existing # keep inline\r\nAPP_KEY=untouched\r\n'
  const suggestions = [
    { key: 'DB_CONNECTION', value: 'pgsql' },
    { key: 'DB_HOST', value: '127.0.0.1' },
    { key: 'DB_PORT', value: '5432' },
  ]
  const preview = mergeEnvironmentSuggestions(source, suggestions)
  assert.equal(preview.content, source + 'DB_PORT=5432\r\n')
  assert.deepEqual(preview.conflicts, [
    { key: 'DB_CONNECTION', current: ['mysql'], suggested: 'pgsql' },
    { key: 'DB_HOST', current: ['existing'], suggested: '127.0.0.1' },
  ])
  const applied = mergeEnvironmentSuggestions(source, suggestions, {
    DB_CONNECTION: 'suggested',
    DB_HOST: 'current',
  })
  assert.equal(applied.content, '# keep this note\r\nDB_CONNECTION=pgsql\r\nDB_HOST=existing # keep inline\r\nAPP_KEY=untouched\r\nDB_PORT=5432\r\n')
  assert.deepEqual(applied.conflicts, [])
})

test('Laravel database presets provide reviewed SQLite, PostgreSQL, and MySQL variables without passwords', () => {
  assert.deepEqual(databaseSuggestions.sqlite, [
    { key: 'DB_CONNECTION', value: 'sqlite' },
    { key: 'DB_DATABASE', value: 'database/database.sqlite' },
  ])
  assert.deepEqual(databaseSuggestions.pgsql, [
    { key: 'DB_CONNECTION', value: 'pgsql' },
    { key: 'DB_HOST', value: '127.0.0.1' },
    { key: 'DB_PORT', value: '5432' },
    { key: 'DB_DATABASE', value: 'laravel' },
    { key: 'DB_USERNAME', value: 'laravel' },
  ])
  assert.deepEqual(databaseSuggestions.mysql, [
    { key: 'DB_CONNECTION', value: 'mysql' },
    { key: 'DB_HOST', value: '127.0.0.1' },
    { key: 'DB_PORT', value: '3306' },
    { key: 'DB_DATABASE', value: 'laravel' },
    { key: 'DB_USERNAME', value: 'laravel' },
  ])
  for (const preset of Object.values(databaseSuggestions)) {
    assert.equal(preset.some(({ key }) => key.includes('PASSWORD')), false)
  }
})

test('only recognized discovery port flags are synchronized and separate PHP services can share a folder', () => {
  const vite = 'npm run dev -- --port 5173 --strictPort'
  const php = 'php artisan serve --host=127.0.0.1 --port=8000'
  const reverb = 'php artisan reverb:start --host=127.0.0.1 --port=8080'
  assert.equal(commandWithPort(vite, 5173, 6000), 'npm run dev -- --port 6000 --strictPort')
  assert.equal(commandWithPort(php, 8000, 8002), 'php artisan serve --host=127.0.0.1 --port=8002')
  assert.equal(commandWithPort('node server.js --port=3000', 3000, 5000), 'node server.js --port=3000')
  assert.equal(commandWithPort(vite, 2222, 6000), vite)
  const app = { name: 'API', path: '/shared', port: 8000, command: php }
  const changed = { ...app, name: 'Renamed API', port: 8002, command: commandWithPort(php, 8000, 8002) }
  assert.equal(sameDiscovery(changed, app), true)
  assert.equal(sameDiscovery({ name: 'Reverb', path: '/shared', port: 8080, command: reverb }, app), false)
})
