process.once('disconnect', () => process.exit(0))

function message(error) {
  if (error instanceof require('./adapter-driver.cjs').BrowserError) return error.message
  // Driver errors may contain passwords, paths, query text or data.
  switch (error.code) {
    case 'MODULE_NOT_FOUND': case 'ERR_UNKNOWN_BUILTIN_MODULE': return 'Database driver unavailable in this build.'
    case 'ECONNREFUSED': case 'ETIMEDOUT': return 'Local server unavailable. Check the host and port.'
    case '28P01': case '28000': case 'ER_ACCESS_DENIED_ERROR': return 'Authentication failed. Verify the local user and password.'
    case '3D000': case 'ER_BAD_DB_ERROR': return 'Database unavailable. Check its name.'
    case '42501': case 'ER_DBACCESS_DENIED_ERROR': case 'ER_TABLEACCESS_DENIED_ERROR': return 'Access denied. Check schema and table permissions.'
    case '57014': case 'ER_QUERY_TIMEOUT': return 'Read timed out. Try an indexed filter.'
    default: return 'Unable to read this database. Verify the target, permissions and filter values.'
  }
}

async function start(config) {
  const { openAdapter } = require('./adapter.cjs')
  const db = await openAdapter(config)
  process.on('message', async ({ query }) => {
    try {
      process.send({ value: await db.read(query) })
    } catch (error) {
      process.send({ error: message(error) })
    }
  })
  process.send({ value: { databases: db.databases, tables: db.tables } })
}
process.once('message', ({ config }) => start(config).catch(error => process.send({ error: message(error) })))
