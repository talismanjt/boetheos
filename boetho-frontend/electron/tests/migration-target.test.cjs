const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { eligible, inspectTarget } = require('../migration-target.cjs')

const sqlite = 'APP_ENV=local\nDB_CONNECTION=sqlite\nDB_DATABASE=database/test.sqlite\n'
const manifest = JSON.stringify({ require: { 'laravel/framework': '^12' } })
const server = (engine, host, user = 'fixture_user', db = 'disposable') =>
  `APP_ENV="development"\nDB_CONNECTION=${engine}\nDB_HOST=${host}\nDB_DATABASE=${db}\n` +
  `DB_USERNAME=${user}\nDB_PASSWORD="private # marker"\n`

async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'migration target ')))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const cwd = path.join(root, 'backend')
  const app = { path: cwd, port: 8000, command: 'php artisan serve --host=127.0.0.1 --port=8000' }
  const env = path.join(cwd, '.env')
  const file = path.join(cwd, 'database/test.sqlite')
  const catalog = path.join(root, 'catalog.sqlite')
  const git = (...args) => execFileSync('git', args, {
    cwd: root, stdio: 'ignore', env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' },
  })
  const inspect = (inherited = {}) => inspectTarget(root, app, catalog, inherited)
  git('init', '-q')
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(path.join(root, '.gitignore'), '.env\n')
  await fs.writeFile(path.join(cwd, 'artisan'), '<?php')
  await fs.writeFile(path.join(cwd, 'composer.json'), manifest)
  await fs.writeFile(env, sqlite)
  await fs.writeFile(file, '')
  await fs.writeFile(catalog, '')
  return { root, app, cwd, env, file, catalog, git, inspect }
}

function sanitized(error) {
  assert.match(error.message, /^Review the Laravel service/)
  assert.doesNotMatch(error.message, /private|fixture_user|marker|migration target|disposable/i)
  assert.equal(error.cause, undefined)
  return true
}

test('eligibility is exact, bounded and independent of database approval', async t => {
  const { root, app, cwd, env } = await fixture(t)
  await fs.rm(env)
  assert.equal(await eligible(root, app), cwd)
  for (const command of ['php artisan serve', 'php artisan queue:work --no-interaction',
    app.command.replace('serve', 'reverb:start'), app.command + '\n', app.command + ' && echo x',
    app.command.replace('8000', '08000'), app.command.replace('127.0.0.1', 'localhost')]) {
    assert.equal(await eligible(root, { ...app, command }), null)
  }
  for (const port of [0, null, '8000', 65536, 2.5]) {
    assert.equal(await eligible(root, { ...app, port, command: app.command.replace('8000', port) }), null)
  }
  assert.equal(await eligible(root, { ...app, port: 1234 }), null)
  const alias = path.join(root, 'alias')
  await fs.symlink(cwd, alias)
  assert.equal(await eligible(root, { ...app, path: alias }), null)
  const composer = path.join(cwd, 'composer.json')
  for (const body of ['{}', 'not-json', manifest + ' '.repeat(256 * 1024)]) {
    await fs.writeFile(composer, body)
    assert.equal(await eligible(root, app), null)
  }
  await fs.writeFile(composer, manifest)
  await fs.link(path.join(cwd, 'artisan'), path.join(cwd, 'copy'))
  assert.equal(await eligible(root, app), null)
  await fs.rm(path.join(cwd, 'artisan'))
  assert.equal(await eligible(root, app), null)
})

test('SQLite lock is canonical; approval follows environment, configuration and file identity, not writes', async t => {
  const { cwd, env, file, inspect } = await fixture(t)
  const initial = await inspect()
  assert.deepEqual(Object.keys(initial).sort(), ['cwd', 'key', 'label', 'network', 'revision'])
  assert.equal(initial.cwd, cwd)
  assert.equal(initial.network, false)
  assert.match(initial.key, /^[0-9a-f]{64}$/)
  assert.match(initial.revision, /^[0-9a-f]{64}$/)
  await fs.appendFile(file, 'SQLite format 3\0')
  assert.deepEqual(await inspect(), initial)
  await fs.writeFile(env, sqlite.replace('database/test.sqlite', `"${file}"`))
  const absolute = await inspect()
  assert.equal(absolute.key, initial.key)
  assert.notEqual(absolute.revision, initial.revision)
  await fs.rename(file, file + '.old')
  await fs.writeFile(file, '')
  let current = await inspect()
  assert.equal(current.key, initial.key)
  assert.notEqual(current.revision, absolute.revision)
  await fs.mkdir(path.join(cwd, 'config'))
  await fs.mkdir(path.join(cwd, 'bootstrap'))
  for (const name of ['config/database.php', 'config/app.php', 'bootstrap/app.php', 'artisan', 'composer.json', '.env']) {
    await fs.appendFile(path.join(cwd, name), '\n')
    const next = await inspect()
    assert.notEqual(next.revision, current.revision)
    assert.equal(next.key, initial.key)
    current = next
  }
})

test('requires an untracked, Git-ignored, unlinked regular .env in the workspace repository', async t => {
  const { root, app, cwd, env, catalog, git, inspect } = await fixture(t)
  await assert.rejects(inspectTarget(cwd, app, catalog, {}), sanitized)
  await fs.writeFile(path.join(root, '.gitignore'), '!.env\n')
  await assert.rejects(inspect(), sanitized)
  await fs.writeFile(path.join(root, '.gitignore'), '.env\n')
  await fs.link(env, path.join(root, 'private'))
  await assert.rejects(inspect(), sanitized)
  await fs.unlink(env)
  await assert.rejects(inspect(), sanitized)
  await fs.symlink(path.join(root, 'private'), env)
  await assert.rejects(inspect(), sanitized)
  await fs.unlink(env)
  await fs.writeFile(env, sqlite)
  git('add', '-f', 'backend/.env')
  await assert.rejects(inspect(), sanitized)
})

test('rejects nonlocal, ambiguous, interpolated, duplicate and overridden stages or connections', async t => {
  const { env, inspect } = await fixture(t)
  for (const key of ['DB_HOST', 'db_password', 'DATABASE_URL', 'APP_ENV', 'APP.ENV', 'DB HOST', 'APP_CONFIG_CACHE', 'APP_BASE_PATH',
    'PGHOSTADDR', 'PGSERVICE', 'MYSQL_UNIX_PORT', 'PHPRC', 'PHP_INI_SCAN_DIR', 'BOETHEOS_LOCAL_DB']) {
    await assert.rejects(inspect({ [key]: '' }), sanitized)
  }
  for (const stage of ['', 'APP_ENV=dev', 'APP_ENV=production', 'APP_ENV=${STAGE}', 'APP_ENV=local\nAPP_ENV=local',
    'APP_ENV=local\nAPP_STAGE=production', 'APP_ENV=local\nNODE_ENV=staging', 'APP_ENV=production\rAPP_ENV=local',
    'OTHER="private\nAPP_ENV=local\nX="', 'APP_ENV=local\napp_env=local', 'APP_ENV=local\nDB_HOST=remote']) {
    await fs.writeFile(env, sqlite.replace('APP_ENV=local', stage))
    await assert.rejects(inspect(), sanitized)
  }
  for (const extra of ['DB_URL=', 'DATABASE_URL=private', 'DB_SOCKET=/private', 'DB_WRITE_HOST=remote',
    'DB_DATABASE=database/test.sqlite', 'APP_CONFIG_CACHE=private', 'APP_BASE_PATH=private', 'DB_HOST=${HOST}',
    'TYPO', 'X=\0', '#'.repeat(256 * 1024)]) {
    await fs.writeFile(env, sqlite + extra)
    await assert.rejects(inspect(), sanitized)
  }
})

test('cached and linked Laravel configuration cannot hide alternate targets', async t => {
  const { root, cwd, inspect } = await fixture(t)
  const cache = path.join(cwd, 'bootstrap/cache/config.php')
  await fs.mkdir(path.dirname(cache), { recursive: true })
  await fs.writeFile(cache, 'private')
  await assert.rejects(inspect(), sanitized)
  await fs.unlink(cache)
  await fs.symlink(path.join(root, 'missing'), cache)
  await assert.rejects(inspect(), sanitized)
  await fs.unlink(cache)
  await fs.symlink(root, path.join(cwd, 'config'))
  await assert.rejects(inspect(), sanitized)
})

test('rejects the alternate .laravel bootstrap directory and live or dangling links', async t => {
  const { root, cwd, inspect } = await fixture(t)
  const alternate = path.join(cwd, '.laravel')
  await fs.mkdir(alternate)
  await assert.rejects(inspect(), sanitized)
  await fs.rmdir(alternate)
  for (const destination of [root, path.join(root, 'missing')]) {
    await fs.symlink(destination, alternate)
    await assert.rejects(inspect(), sanitized)
    await fs.unlink(alternate)
  }
})

test('rejects literal quotes left in an existing SQLite path after dotenv unquoting', async t => {
  const { cwd, env, inspect } = await fixture(t)
  for (const [outer, inner] of [['"', "'"], ["'", '"']]) {
    const name = `${inner}test.sqlite${inner}`
    await fs.writeFile(path.join(cwd, name), '')
    await fs.writeFile(env, sqlite.replace('database/test.sqlite', `${outer}${name}${outer}`))
    await assert.rejects(inspect(), sanitized)
  }
})

test('SQLite rejects URLs, traversal, nonfiles, links, missing targets and the catalog including aliases', async t => {
  const { root, cwd, app, env, file, inspect } = await fixture(t)
  const alias = path.join(root, 'alias')
  await fs.symlink(file, alias)
  for (const catalog of [file, alias]) await assert.rejects(inspectTarget(root, app, catalog, {}), sanitized)
  await fs.symlink(file, path.join(cwd, 'link'))
  for (const name of ['file:database/test.sqlite', ':memory:', '../catalog.sqlite', 'database/test.sqlite?mode=ro',
    'database/test.sqlite/.', 'database', 'missing', 'link', '${DB_NAME}', 'false', 'null', '']) {
    await fs.writeFile(env, sqlite.replace('database/test.sqlite', name))
    await assert.rejects(inspect(), sanitized)
  }
  await fs.writeFile(env, sqlite)
  await fs.writeFile(file, 'not a database')
  await assert.rejects(inspect(), sanitized)
  await fs.writeFile(file, '')
  await fs.symlink(file, file + '-wal')
  await assert.rejects(inspect(), sanitized)
  await fs.unlink(file + '-wal')
  await fs.link(file, path.join(root, 'hardlink'))
  await assert.rejects(inspect(), sanitized)
})

test('network locks normalize loopback aliases and exclude credentials; confirmation identifies only the target', async t => {
  const { env, inspect } = await fixture(t)
  for (const [engine, port] of [['mysql', 3306], ['pgsql', 5432]]) {
    await fs.writeFile(env, server(engine, '127.0.0.1'))
    const initial = await inspect()
    assert.equal(initial.network, true)
    assert.match(initial.label, new RegExp(`:${port}.*disposable`))
    assert.doesNotMatch(JSON.stringify(initial), /private # marker|fixture_user/)
    await fs.writeFile(env, server(engine, '::1', 'other_user') + `DB_PORT=${port}`)
    const alternate = await inspect()
    assert.equal(alternate.key, initial.key)
    assert.notEqual(alternate.revision, initial.revision)
    assert.ok(alternate.label.includes('[::1]'))
    await fs.writeFile(env, server(engine, '127.0.0.1') + `DB_PORT=${port + 1}`)
    assert.notEqual((await inspect()).key, initial.key)
    await fs.writeFile(env, server(engine, '127.0.0.1', 'fixture_user', 'other'))
    assert.notEqual((await inspect()).key, initial.key)
  }
})

test('rejects remote or ambiguous PDO connection fields without disclosing literals', async t => {
  const { env, inspect } = await fixture(t)
  const local = server('pgsql', '127.0.0.1')
  for (const content of [server('mysql', 'localhost'), server('pgsql', 'localhost'),
    server('pgsql', 'db.private'), server('mysql', '0.0.0.0'),
    server('pgsql', '127.0.0.1,remote'), server('pgsql', '/private'), server('mariadb', '127.0.0.1'),
    local.replace('disposable', 'db;host=private'), local.replace('disposable', 'postgres'),
    ...['DB_PORT=0', 'DB_PORT=65536', 'DB_PORT=5e3', 'DB_PORT=03306', 'DB_HOST=private', 'DB_SOCKET=private',
      'PGSERVICE=private', 'DB_URL=private', 'DB_READ_HOST=private', 'DB_SSLMODE=prefer;host=remote',
      'DB_CHARSET=utf8;host=remote'].map(extra => local + extra)]) {
    await fs.writeFile(env, content)
    await assert.rejects(inspect(), sanitized)
  }
})
