import { spawn } from 'node:child_process'
import electron from 'electron'
import { createServer } from 'vite'

const server = await createServer({
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
})
await server.listen()
const desktop = spawn(electron, ['.', '--dev-ui'], { stdio: 'inherit' })
process.once('SIGINT', () => desktop.kill('SIGINT'))
process.once('SIGTERM', () => desktop.kill('SIGTERM'))
desktop.once('exit', async (code) => {
  await server.close()
  process.exitCode = code ?? 0
})
desktop.once('error', async (error) => {
  console.error(error.message)
  await server.close()
  process.exitCode = 1
})
