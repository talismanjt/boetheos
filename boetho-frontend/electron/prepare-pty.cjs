// npm can extract the macOS spawn helper without its executable bit.
if (process.platform === 'darwin') {
  const fs = require('node:fs')
  const path = require('node:path')
  const base = path.dirname(require.resolve('node-pty/package.json'))
  for (const folder of ['build/Release', `prebuilds/darwin-${process.arch}`]) {
    const helper = path.join(base, folder, 'spawn-helper')
    if (fs.existsSync(helper)) fs.chmodSync(helper, 0o755)
  }
}
