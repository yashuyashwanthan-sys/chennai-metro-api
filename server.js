#!/usr/bin/env node
// Starts the HTTP API:   npm start      (or: node server.js)
// The terminal tool is unchanged:   node metro.js ...

import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createApp } from './server/app.js'
import { loadServerConfig } from './server/config.js'

// Optional local settings file. Real environment variables (e.g. on Render) always win.
// process.loadEnvFile needs Node 20.12+; on older Node just set variables in the shell instead.
const envFile = fileURLToPath(new URL('./.env', import.meta.url))
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envFile)
  } catch (e) {
    console.warn(`Could not read .env: ${e.message}`)
  }
}

const config = loadServerConfig()
const app = createApp(config)

// Startup and runtime errors (port already taken, permission denied, ...) arrive as the
// server's "error" event. Express 5 also passes the same startup error to the listen callback,
// so both go through this one function; it exits, so it never prints twice.
function onServerError(err) {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} is already in use. Pick another one, e.g. in PowerShell:\n  $env:PORT=4000; npm start`)
  } else if (err.code === 'EACCES') {
    console.error(`No permission to listen on port ${config.port}. Use a port above 1024.`)
  } else {
    console.error('Server error:', err.message)
  }
  process.exit(1)
}

const server = app.listen(config.port, config.host, err => {
  if (err) return onServerError(err)
  const { port } = server.address()
  console.log(`Chennai Metro API running (${config.nodeEnv})`)
  console.log(`  local:   http://localhost:${port}/health`)
  console.log(`  journey: http://localhost:${port}/api/v1/journey?from=Guindy&to=Airport`)
  console.log(`  listening on ${config.host}:${port}`)
})
server.on('error', onServerError)

// Hosting platforms stop the app with SIGTERM; finish in-flight requests first.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`${signal} received, shutting down`)
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 10_000).unref()
  })
}
