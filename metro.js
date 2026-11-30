#!/usr/bin/env node
// Entry point:  node metro.js "Guindy" "Airport"
import { main } from './src/cli.js'

main(process.argv.slice(2)).then(
  code => { process.exitCode = code },
  err => { console.error('Unexpected error:', err?.message ?? err); process.exitCode = 1 }
)
