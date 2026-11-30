// A tiny client for the Chennai Metro API - the same fetch() code works in a website,
// React Native, Expo, and Node.js 18+.
//
//   node examples/client.mjs Guindy Airport
//   node examples/client.mjs "Wimco Nagar Depot" Airport 09:00
//
// Point it at a deployed server with:   $env:METRO_API_URL="https://your-app.onrender.com"
//                                        node examples/client.mjs Guindy Airport

const BASE_URL = (process.env.METRO_API_URL ?? 'http://localhost:3000').replace(/\/$/, '')

/** Ask the API for a journey. Throws an Error with .code (e.g. "STATION_NOT_FOUND") on failure. */
export async function getJourney(from, to, { depart, day } = {}) {
  const params = new URLSearchParams({ from, to })   // URLSearchParams encodes spaces etc. for you
  if (depart) params.set('depart', depart)
  if (day) params.set('day', day)

  const res = await fetch(`${BASE_URL}/api/v1/journey?${params}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(70_000) // free hosting can take ~1 minute to wake up
  })
  const json = await res.json()

  if (!json.ok) {
    const err = new Error(json.error.message)
    err.code = json.error.code
    err.details = json.error.details
    throw err
  }
  return json.data
}

// ---- command-line demo (only runs when this file is executed directly) ----
import { fileURLToPath } from 'node:url'
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [from, to, depart] = process.argv.slice(2)
  if (!from || !to) {
    console.error('usage: node examples/client.mjs <from> <to> [HH:MM]')
    process.exit(1)
  }
  try {
    const j = await getJourney(from, to, { depart })
    console.log(`${j.from.station} -> ${j.to.station}`)
    console.log(`time : ${j.time_min} mins (estimated)`)
    console.log(`fare : Rs ${j.fare.token}  (Smart Card / QR: Rs ${j.fare.smart_card})`)
    console.log(`via  : ${j.legs.map(l => l.line_name).join(' -> ')}`)
  } catch (e) {
    console.error(`Request failed [${e.code ?? e.name}]: ${e.message}`)
    if (e.details?.candidates) console.error('Did you mean:', e.details.candidates.join(', '))
    process.exit(1)
  }
}
