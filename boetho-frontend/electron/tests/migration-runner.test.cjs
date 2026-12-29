const assert = require('node:assert/strict')
const { execFileSync, spawnSync } = require('node:child_process')
const { getEventListeners } = require('node:events')
const { existsSync } = require('node:fs')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { inspect } = require('node:util')
const { runMigration } = require('../migration-runner.cjs')

const windows = process.platform === 'win32'
const platformEnv = windows ? { SystemRoot: process.env.SystemRoot, TEMP: tmpdir(), TMP: tmpdir() } : {}
const secret = 'private-fixture-marker'

async function folder(t) {
  const temp = await fs.mkdtemp(path.join(tmpdir(), 'boetheos migration '))
  t.after(() => fs.rm(temp, { recursive: true, force: true }))
  return fs.realpath(temp)
}

async function fakePhp(t, script) {
  const cwd = await folder(t)
  const env = { ...platformEnv, PATH: cwd, PRIVATE_VALUE: secret }
  if (windows) {
    await fs.copyFile(process.execPath, path.join(cwd, 'php.exe'))
  } else {
    await fs.symlink(process.execPath, path.join(cwd, 'php'))
  }
  await fs.writeFile(path.join(cwd, 'artisan'), script)
  return { cwd, env }
}

function sanitized(pattern) {
  return error => {
    assert.match(error.message, pattern)
    assert.ok(!inspect(error, { showHidden: true }).includes(secret))
    return true
  }
}

test('runs only the fixed arguments in the supplied folder and discards output', async t => {
  const options = await fakePhp(t, `
    const fs = require('node:fs')
    if (process.env.PRIVATE_VALUE !== '${secret}') process.exit(1)
    fs.writeFileSync('args', JSON.stringify(process.argv.slice(1)))
    fs.writeSync(1, process.env.PRIVATE_VALUE.repeat(100000))
    fs.writeSync(2, process.env.PRIVATE_VALUE)
  `)
  const signal = new AbortController().signal
  assert.equal(await runMigration({ ...options, signal, command: 'ignored', args: ['--force'] }), undefined)
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(options.cwd, 'args'))), [
    path.join(options.cwd, 'artisan'), 'migrate', '--no-interaction',
  ])
  assert.equal(getEventListeners(signal, 'abort').length, 0)
})

test('missing PHP and synchronous spawn failures report a safe next step', async t => {
  const cwd = await folder(t)
  const env = { ...platformEnv, PATH: cwd }
  await assert.rejects(runMigration({ cwd, env }), sanitized(/check the PHP installation/i))
  await assert.rejects(runMigration({ cwd, env: { ...env, BAD: secret + '\0' } }), sanitized(/PHP/))
})

test('nonzero exits and signal deaths never forward output or launch diagnostics', async t => {
  const options = await fakePhp(t, `
    require('node:fs').writeSync(2, 'SQL ' + process.env.PRIVATE_VALUE)
    process.exit(9)
  `)
  await assert.rejects(runMigration(options), sanitized(/migrations failed/i))
  await fs.writeFile(path.join(options.cwd, 'artisan'), `process.kill(process.pid, 'SIGKILL')`)
  await assert.rejects(runMigration(options), sanitized(/migrations failed/i))
})

test('an already cancelled request never starts PHP or reports its abort reason', async t => {
  const options = await fakePhp(t, `require('node:fs').writeFileSync('ran', '')`)
  await assert.rejects(runMigration({ ...options, signal: AbortSignal.abort(secret) }), sanitized(/cancelled/i))
  assert.equal(existsSync(path.join(options.cwd, 'ran')), false)
})

test('a temporarily inaccessible process group requires a confirmed exit', { skip: windows }, async t => {
  const options = await fakePhp(t, 'process.exit(0)')
  let checks = 0
  const kill = process.kill
  t.mock.method(process, 'kill', (pid, signal) => {
    if (pid >= 0) return kill(pid, signal)
    if (signal === 0 && ++checks === 2) throw Object.assign(new Error(), { code: 'ESRCH' })
    throw Object.assign(new Error(), { code: 'EPERM' })
  })
  await runMigration(options)
  assert.equal(checks, 2)
})

test('a zero exit cannot override an unconfirmed cleanup', { skip: windows }, async t => {
  const options = await fakePhp(t, 'process.exit(0)')
  const kill = process.kill
  t.mock.method(process, 'kill', (pid, signal) => {
    if (pid < 0) throw Object.assign(new Error(secret), { code: 'EPERM' })
    return kill(pid, signal)
  })
  await assert.rejects(runMigration(options), error => {
    assert.equal(error.code, 'MIGRATION_CLEANUP')
    return sanitized(/could not confirm migration cleanup/i)(error)
  })
})

for (const mode of ['cancel', 'timeout', 'parent exited']) {
  test(`${mode}: reaps a stubborn grandchild after its intermediate parent exits`, { timeout: 25_000 }, async t => {
    const options = await fakePhp(t, `
      const fs = require('node:fs')
      const { spawn } = require('node:child_process')
      process.on('SIGTERM', () => process.exit(0))
      const middle = spawn(process.execPath, ['middle.cjs'], { stdio: 'ignore' })
      middle.on('exit', code => {
        if (code !== 0) process.exit(1)
        const grandchild = Number(fs.readFileSync('ready'))
        process.kill(grandchild, 0)
        fs.writeFileSync('pids', JSON.stringify([process.pid, middle.pid, grandchild]))
        if ('${mode}' !== 'parent exited') setTimeout(() => process.exit(2), 20000)
      })
    `)
    await fs.writeFile(path.join(options.cwd, 'middle.cjs'), `
      const fs = require('node:fs')
      const { spawn } = require('node:child_process')
      spawn(process.execPath, ['-e', \`
        process.on('SIGTERM', () => {})
        require('node:fs').writeFileSync('ready', String(process.pid))
        setTimeout(() => process.exit(2), 20000)
      \`], { stdio: 'ignore' })
      setInterval(() => { if (fs.existsSync('ready')) process.exit(0) }, 10)
    `)
    const controller = new AbortController()
    const signal = controller.signal
    const file = path.join(options.cwd, 'pids')
    const result = runMigration({ ...options, signal, timeoutMs: mode === 'timeout' ? (windows ? 6000 : 2500) : 15000 })
    const finished = mode === 'parent exited' ? result :
      assert.rejects(result, sanitized(mode === 'cancel' ? /cancelled/i : /timed out/i))
    if (mode === 'cancel') {
      await t.waitFor(async () => JSON.parse(await fs.readFile(file)), { timeout: 10000 })
      controller.abort(secret)
    }
    await finished
    const pids = JSON.parse(await fs.readFile(file))
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    if (!windows) assert.throws(() => process.kill(-pids[0], 0), { code: 'ESRCH' })
    assert.equal(getEventListeners(signal, 'abort').length, 0)
  })
}

const autoload = path.resolve(__dirname, '../../../boetho-backend/vendor/autoload.php')
const phpEnv = { ...platformEnv, PATH: process.env.PATH }
const hasSqlite = spawnSync('php', ['-r', 'exit(extension_loaded("pdo_sqlite") ? 0 : 1);'], {
  env: phpEnv, stdio: 'ignore',
}).status === 0

test('real Laravel runs a pending migration and a subsequent no-op against disposable SQLite', {
  skip: (!hasSqlite || !existsSync(autoload)) && 'Requires PHP with PDO SQLite and installed boetho-backend vendor packages.',
}, async t => {
  const cwd = await folder(t)
  const env = { ...phpEnv, HOME: cwd }
  const git = (...args) => execFileSync('git', args, { cwd, env, stdio: 'ignore' })
  git('init', '--quiet')
  await fs.writeFile(path.join(cwd, '.gitignore'), '/.env\n/database/*.sqlite\n')
  await fs.mkdir(path.join(cwd, 'bootstrap/cache'), { recursive: true })
  await fs.mkdir(path.join(cwd, 'database/migrations'), { recursive: true })
  await fs.writeFile(path.join(cwd, 'database/local.sqlite'), '')
  await fs.writeFile(path.join(cwd, '.env'), 'APP_ENV=local\nDB_CONNECTION=sqlite\nDB_DATABASE=database/local.sqlite\n')
  git('check-ignore', '.env')
  git('check-ignore', 'database/local.sqlite')
  await fs.writeFile(path.join(cwd, 'composer.json'), '{"require":{"laravel/framework":"*"}}')
  await fs.writeFile(path.join(cwd, 'artisan'), `<?php
require getenv('FIXTURE_AUTOLOAD');
$app = Illuminate\\Foundation\\Application::configure(basePath: __DIR__)->withExceptions()->create();
exit($app->handleCommand(new Symfony\\Component\\Console\\Input\\ArgvInput()));
`)
  await fs.writeFile(path.join(cwd, 'database/migrations/2026_01_01_000000_create_probe.php'), `<?php
return new class extends Illuminate\\Database\\Migrations\\Migration {
    public function up(): void
    {
        Illuminate\\Support\\Facades\\DB::statement('CREATE TABLE probe (id INTEGER PRIMARY KEY)');
    }
};
`)
  const options = { cwd, env: { ...env, FIXTURE_AUTOLOAD: autoload } }
  const verify = () => execFileSync('php', ['-r', `
    $db = new PDO("sqlite:database/local.sqlite");
    $db->query("SELECT id FROM probe");
    exit((int) $db->query("SELECT COUNT(*) FROM migrations")->fetchColumn() === 1 ? 0 : 1);
  `], { cwd, env, stdio: 'ignore' })
  await runMigration(options)
  verify()
  await runMigration(options)
  verify()
})
