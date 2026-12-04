import { spawnSync } from 'node:child_process'
import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const source = fileURLToPath(new URL('../../boetho-backend/', import.meta.url))
const destination = fileURLToPath(new URL('../.staged-backend/', import.meta.url))
const entries = ['app', 'artisan', 'bootstrap', 'composer.json', 'composer.lock', 'config', 'database',
  'Modules', 'modules_statuses.json', 'public', 'resources', 'routes', '.env.example']

await rm(destination, { recursive: true, force: true })
await mkdir(destination, { recursive: true })
for (const entry of entries) {
  await cp(path.join(source, entry), path.join(destination, entry), {
    recursive: true,
    filter: (filename) => {
      const relative = path.relative(source, filename).split(path.sep)
      return !relative.some((part) => part === '.env' || part === '.git' ||
        (part.startsWith('.env.') && part !== '.env.example') || /\.(sqlite|log)$/i.test(part)) &&
        !(relative[0] === 'bootstrap' && relative[1] === 'cache' && relative.length > 2)
    },
  })
}
for (const directory of ['bootstrap/cache', 'storage/app/private', 'storage/app/public', 'storage/framework/cache/data',
  'storage/framework/sessions', 'storage/framework/views', 'storage/logs']) {
  await mkdir(path.join(destination, directory), { recursive: true })
}

const install = spawnSync('composer', ['install', '--no-dev', '--no-scripts', '--prefer-dist',
  '--no-interaction', '--no-progress', '--optimize-autoloader'], { cwd: destination, stdio: 'inherit' })
if (install.error) throw install.error
process.exitCode = install.status ?? 1
