// Terminal front-end. No UI libraries, no dependencies - only Node's built-ins.
//
//   node metro.js "Guindy" "Airport"          one-shot answer
//   node metro.js                              interactive prompt
//   node metro.js --list                       all stations

import readline from 'node:readline'
import { getJourney, listStations, resolveStation, parseDay, parseDepart, MetroError } from './index.js'
import { CONFIG } from './config.js'
import { meta, lines, stationByCode } from './data.js'

const HELP = `
Chennai Metro (CMRL) - travel time and fare between two stations

USAGE
  node metro.js                            interactive mode (asks for start and destination)
  node metro.js <from> <to> [options]      one answer, then exit
  node metro.js <from> to <to> [options]   same, quotes not needed
  node metro.js --list                     show every station

EXAMPLES
  node metro.js "Wimco Nagar Depot" "Airport"
  node metro.js Guindy to Koyambedu --details
  node metro.js Egmore Vadapalani --depart 18:30 --json

OPTIONS
  -v, --details        also show stops, waiting time, interchange and station list
  -j, --json           machine-readable JSON output (for scripts / other programs)
      --depart HH:MM   departure time, 24-hour IST (default: now)   [alias: --at]
      --day D          weekday | saturday | sunday  (default: today)
  -l, --list           list all stations and lines
  -h, --help           show this help

EXIT CODES
  0 answer printed    1 bad usage    2 station not found / ambiguous

NOTES
  * "time" is the estimated minutes on the metro (riding + changing trains).
    Waiting for the first train is shown separately with --details.
  * Station names are forgiving: "airport", "central", "alandur", "B22" and small typos work.
`

// ---------------------------------------------------------------- args
const VALUE_FLAGS = { '--from': 'from', '--to': 'to', '--depart': 'depart', '--at': 'depart', '--day': 'day' }
const BOOL_FLAGS = {
  '--json': 'json', '-j': 'json', '--details': 'details', '-v': 'details',
  '--list': 'list', '-l': 'list', '--help': 'help', '-h': 'help'
}

function parseArgs(argv) {
  const o = { positionals: [] }
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i]
    let inline
    if (a.startsWith('--') && a.includes('=')) [a, inline] = [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]
    if (a in BOOL_FLAGS) o[BOOL_FLAGS[a]] = true
    else if (a in VALUE_FLAGS) {
      const v = inline ?? argv[++i]
      if (v === undefined) throw new UsageError(`${a} needs a value`)
      o[VALUE_FLAGS[a]] = v
    } else if (a.startsWith('-') && a.length > 1 && !/^-\d/.test(a)) throw new UsageError(`Unknown option ${a}`)
    else o.positionals.push(a)
  }
  return o
}

class UsageError extends Error {}

function placesFrom(o) {
  const p = o.positionals
  if (o.from || o.to) {
    if (!(o.from && o.to)) throw new UsageError('Give both --from and --to')
    return [o.from, o.to]
  }
  if (p.length === 0) return null
  if (p.length === 2) return p
  const i = p.findIndex(w => ['to', '->', '→'].includes(w.toLowerCase()))
  if (i > 0 && i < p.length - 1) return [p.slice(0, i).join(' '), p.slice(i + 1).join(' ')]
  throw new UsageError(`Could not tell the start from the destination. Put each place in quotes, or use the word "to":\n  node metro.js "Wimco Nagar" "Airport"\n  node metro.js Wimco Nagar to Airport`)
}

// ---------------------------------------------------------------- output
const money = n => `${CONFIG.CURRENCY_LABEL} ${n}`
const mins = n => `${n} min${n === 1 ? '' : 's'}`

function routeSummary(r) {
  const names = r.legs.map(l => l.line_name).join('  ->  ')
  return r.interchanges.length ? `${names}   (change at ${r.interchanges.map(i => i.station).join(', ')})` : names
}

function formatText(r, { details }) {
  const out = []
  out.push(`${r.from.station}  ->  ${r.to.station}`)
  for (const side of [r.from, r.to]) {
    if (side.matched === 'fuzzy') out.push(`(understood "${side.query}" as ${side.station})`)
  }
  out.push('')
  out.push(`time  : ${mins(r.time_min)} (estimated)`)
  out.push(`fare  : ${money(r.fare.token)}  (Smart Card / QR: ${money(r.fare.smart_card)})`)
  out.push(`route : ${routeSummary(r)}`)
  if (!r.service_running) {
    out.push(`note  : Metro is not running at ${r.depart.time} (${r.depart.day_type} service ${r.service_hours}). Figures assume normal service.`)
  }
  if (details) {
    out.push('')
    out.push(`stops          : ${r.stops}  (${r.distance_km} km)`)
    out.push(`train every    : ${r.headway_min} min  (${r.depart.day_type}, ${r.depart.time}${r.depart.assumed_now ? ' - now' : ''})`)
    out.push(`wait for train : ~${r.wait_min} min  (${CONFIG.BOARDING_BUFFER_MIN} min to platform + average wait)`)
    out.push(`total + wait   : ~${mins(r.total_with_wait_min)}`)
    out.push(`smart card/QR  : ${meta.discount_pct}% cheaper than the token fare`)
    out.push('')
    r.legs.forEach((leg, i) => {
      if (i > 0) {
        const ic = r.interchanges[i - 1]
        out.push(`   -- change at ${ic.station}: ${ic.from_line} -> ${ic.to_line}, ~${mins(ic.transfer_min)}`)
      }
      out.push(`${leg.line_name}: ${leg.from} -> ${leg.to}  (${leg.stops} stop${leg.stops === 1 ? '' : 's'}, ${leg.distance_km} km, ~${mins(leg.ride_min)})`)
      out.push(`   ${leg.stations.join(' > ')}`)
    })
    out.push('')
    out.push(`Fares: CMRL table updated ${r.fare_table_updated}. Time is a model (${CONFIG.AVG_SPEED_KMH} km/h + ${CONFIG.DWELL_MIN_PER_STOP} min per stop), not live train data.`)
  }
  return out.join('\n')
}

function formatJson(r) {
  return JSON.stringify({ ok: true, time: mins(r.time_min), ...r }, null, 2)
}

function formatErrorJson(e) {
  return JSON.stringify({ ok: false, error: { code: e.code ?? 'ERROR', message: e.message, ...(e.details ?? {}) } }, null, 2)
}

function stationList() {
  const out = []
  for (const [key, L] of Object.entries(lines)) {
    out.push(`${L.name}  (${L.stations.length} stations)`)
    for (const code of L.stations) {
      const s = stationByCode.get(code)
      const other = s.lines.filter(l => l !== key).map(l => lines[l].name)
      out.push(`  ${code.padEnd(4)} ${s.name}${other.length ? `   <- interchange with ${other.join(' & ')}` : ''}`)
    }
    out.push('')
  }
  return out.join('\n')
}

// ---------------------------------------------------------------- one-shot
function runOnce([from, to], o) {
  try {
    const r = getJourney(from, to, { depart: o.depart, day: o.day })
    console.log(o.json ? formatJson(r) : formatText(r, o))
    return 0
  } catch (e) {
    if (!(e instanceof MetroError)) throw e
    if (o.json) console.log(formatErrorJson(e))
    else {
      console.error(`Error: ${e.message}`)
      if (e.code === 'STATION_AMBIGUOUS') console.error('Please be more specific, or run with --list to see exact names.')
      if (e.code === 'STATION_NOT_FOUND') console.error('Run with --list to see all stations.')
    }
    return e.code === 'STATION_NOT_FOUND' || e.code === 'STATION_AMBIGUOUS' ? 2 : 1
  }
}

// ---------------------------------------------------------------- interactive
function makeAsker(rl) {
  const queue = []
  let waiting = null
  let closed = false
  rl.on('line', l => { if (waiting) { const w = waiting; waiting = null; w(l) } else queue.push(l) })
  rl.on('close', () => { closed = true; if (waiting) { const w = waiting; waiting = null; w(null) } })
  return prompt => {
    rl.setPrompt(prompt)
    rl.prompt()
    if (queue.length) return Promise.resolve(queue.shift())
    if (closed) return Promise.resolve(null)
    return new Promise(res => { waiting = res })
  }
}

const EXIT_WORDS = new Set(['exit', 'quit', 'q'])
const QUIT = Symbol('quit')

/** Ask until we have one station. Returns {station, via}, or QUIT. */
async function askStation(ask, label, preset) {
  let text = preset
  for (;;) {
    if (text === undefined) {
      text = await ask(`${label} : `)
      if (text === null) return QUIT
    }
    text = text.trim()
    if (EXIT_WORDS.has(text.toLowerCase())) return QUIT
    if (text.toLowerCase() === 'list') { console.log('\n' + stationList()); text = undefined; continue }
    if (!text) { text = undefined; continue }

    const r = resolveStation(text)
    if (r.status === 'ok') return { station: r.station, via: r.via, query: text }
    if (r.status === 'ambiguous') {
      const c = r.candidates.slice(0, 9)
      console.log(`"${text}" could be:`)
      c.forEach((s, i) => console.log(`  ${i + 1}) ${s.name}  (${s.lines.map(l => lines[l].name).join(' / ')})`))
      if (r.candidates.length > c.length) console.log(`  ...and ${r.candidates.length - c.length} more - type more of the name`)
      const ans = await ask(`Pick 1-${c.length}, or type the name again : `)
      if (ans === null) return QUIT
      const n = Number(ans.trim())
      if (Number.isInteger(n) && n >= 1 && n <= c.length) return { station: c[n - 1], via: 'exact', query: text }
      text = ans
      continue
    }
    console.log(`No station found for "${text}".` + (r.suggestions.length ? ` Did you mean: ${r.suggestions.map(s => s.name).join(', ')}?` : ''))
    console.log('(type "list" to see all stations)')
    text = undefined
  }
}

async function interactive(o) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const ask = makeAsker(rl)
  console.log('Chennai Metro - travel time and fare')
  console.log('Type a station name. Commands: list, exit\n')
  for (;;) {
    const a = await askStation(ask, 'From')
    if (a === QUIT) break
    const b = await askStation(ask, 'To  ')
    if (b === QUIT) break
    try {
      const r = getJourney(
        { ...a.station }, { ...b.station },
        { depart: o.depart, day: o.day }
      )
      r.from.query = a.query; r.from.matched = a.via
      r.to.query = b.query; r.to.matched = b.via
      console.log('\n' + (o.json ? formatJson(r) : formatText(r, o)) + '\n')
    } catch (e) {
      if (!(e instanceof MetroError)) throw e
      console.log(`\n${e.message}\n`)
    }
  }
  rl.close()
  return 0
}

// ---------------------------------------------------------------- main
export async function main(argv) {
  let o
  try {
    o = parseArgs(argv)
    if (o.help) { console.log(HELP); return 0 }
    if (o.list) {
      console.log(o.json ? JSON.stringify(listStations(), null, 2) : stationList())
      return 0
    }
    if (o.depart) parseDepart(o.depart)
    if (o.day) parseDay(o.day)
    const places = placesFrom(o)
    return places ? runOnce(places, o) : await interactive(o)
  } catch (e) {
    if (e instanceof UsageError || e instanceof MetroError) {
      if (o?.json) console.log(formatErrorJson(e))
      else console.error(`Error: ${e.message}\nRun "node metro.js --help" for usage.`)
      return 1
    }
    throw e
  }
}
