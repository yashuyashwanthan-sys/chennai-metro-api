// Public API of the project. The CLI is a thin wrapper around getJourney().
//
//   import { getJourney } from './src/index.js'
//   const r = getJourney('Guindy', 'Airport')
//   r.time_min   -> 13
//   r.fare.token -> 30

import { CONFIG } from './config.js'
import { meta, stations, lines } from './data.js'
import { resolveStation } from './resolver.js'
import { planTrip, hm, serviceHours } from './planner.js'

export { resolveStation, planTrip }

export class MetroError extends Error {
  /** @param {'STATION_NOT_FOUND'|'STATION_AMBIGUOUS'|'SAME_STATION'|'BAD_TIME'|'BAD_DAY'} code */
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'MetroError'
    this.code = code
    this.details = details
  }
}

const DAY_TYPES = {
  weekday: 'weekday', weekdays: 'weekday', mon: 'weekday', tue: 'weekday', wed: 'weekday', thu: 'weekday', fri: 'weekday',
  monday: 'weekday', tuesday: 'weekday', wednesday: 'weekday', thursday: 'weekday', friday: 'weekday',
  sat: 'saturday', saturday: 'saturday', sun: 'sunday', sunday: 'sunday'
}

export function parseDay(text) {
  const d = DAY_TYPES[String(text).trim().toLowerCase()]
  if (!d) throw new MetroError('BAD_DAY', `Unknown day "${text}". Use weekday, saturday or sunday.`)
  return d
}

export function parseDepart(text) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(text).trim())
  if (!m) throw new MetroError('BAD_TIME', `Bad time "${text}". Use 24-hour HH:MM, for example 08:30.`)
  return +m[1] * 60 + +m[2]
}

/** Current day-type and minute-of-day in India (IST), whatever the computer's own timezone is. */
export function nowIST(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: CONFIG.TIMEZONE, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date)
  const get = t => parts.find(p => p.type === t)?.value
  const wd = get('weekday')
  return {
    dayType: wd === 'Sat' ? 'saturday' : wd === 'Sun' ? 'sunday' : 'weekday',
    minute: +get('hour') * 60 + +get('minute')
  }
}

export function listStations() {
  return stations.map(s => ({
    code: s.code,
    name: s.name,
    lines: s.lines.map(l => lines[l].name),
    interchange: s.lines.length > 1
  }))
}

function toStation(which, value) {
  if (value && typeof value === 'object' && value.code) return { station: value, via: 'exact' }
  const r = resolveStation(value)
  if (r.status === 'ok') return r
  if (r.status === 'ambiguous') {
    throw new MetroError(
      'STATION_AMBIGUOUS',
      `"${value}" matches more than one station: ${r.candidates.map(c => c.name).join(', ')}`,
      { which, input: value, candidates: r.candidates.map(c => c.name) }
    )
  }
  throw new MetroError(
    'STATION_NOT_FOUND',
    `No metro station found for "${value}".` +
      (r.suggestions.length ? ` Did you mean: ${r.suggestions.map(c => c.name).join(', ')}?` : ''),
    { which, input: value, suggestions: r.suggestions.map(c => c.name) }
  )
}

/**
 * Time + fare between two metro stations.
 * @param {string|object} from  place name / alias / station code (or an already-resolved station object)
 * @param {string|object} to
 * @param {{depart?:string, day?:string}} [opts]  depart "HH:MM" (default: now, IST); day weekday|saturday|sunday (default: today)
 */
export function getJourney(from, to, opts = {}) {
  const a = toStation('from', from)
  const b = toStation('to', to)
  if (a.station.code === b.station.code) {
    throw new MetroError('SAME_STATION', `Start and destination are the same station (${a.station.name}).`)
  }

  const now = nowIST()
  const dayType = opts.day ? parseDay(opts.day) : now.dayType
  const departMinute = opts.depart ? parseDepart(opts.depart) : now.minute

  const trip = planTrip(a.station.code, b.station.code, { dayType, departMinute })
  const hours = serviceHours(dayType)

  return {
    from: { query: typeof from === 'string' ? from : from.name, station: a.station.name, code: a.station.code, matched: a.via },
    to: { query: typeof to === 'string' ? to : to.name, station: b.station.name, code: b.station.code, matched: b.via },
    ...trip,
    depart: { day_type: dayType, time: hm(departMinute), assumed_now: !opts.depart },
    service_hours: `${hours.start}-${hours.end}`,
    estimated: true,
    fare_table_updated: meta.fare_table_updated
  }
}
