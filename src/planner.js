// Route finding + travel-time estimate + fare lookup between two metro stations.

import { CONFIG } from './config.js'
import { graph, stationByCode, lines, fares, headways, meta } from './data.js'

const round1 = x => Math.round(x * 10) / 10
const round6 = x => Math.round(x * 1e6) / 1e6

export const hm = minute => {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}

/**
 * Shortest route by DISTANCE (fewest stops breaks ties).
 * Distance matters: Wimco Nagar Depot -> Vadapalani is 25 stops either via MGR Central
 * (28.8 km) or via Alandur (31.2 km). CMRL prices/measures the shorter one.
 * @returns {Array<{from:string,to:string,km:number,line:string}>}
 */
export function findPath(fromCode, toCode) {
  const best = new Map([[fromCode, { km: 0, hops: 0, edge: null }]])
  const open = new Set([fromCode])
  const done = new Set()
  while (open.size) {
    let cur = null
    for (const c of open) {
      const b = best.get(c)
      const bc = cur && best.get(cur)
      if (!cur || b.km < bc.km || (b.km === bc.km && b.hops < bc.hops)) cur = c
    }
    open.delete(cur)
    if (cur === toCode) break
    done.add(cur)
    const here = best.get(cur)
    for (const e of graph.get(cur)) {
      if (done.has(e.to)) continue
      const km = round6(here.km + e.km), hops = here.hops + 1
      const old = best.get(e.to)
      if (!old || km < old.km || (km === old.km && hops < old.hops)) {
        best.set(e.to, { km, hops, edge: { from: cur, to: e.to, km: e.km, line: e.line } })
        open.add(e.to)
      }
    }
  }
  const path = []
  for (let c = toCode; best.get(c)?.edge; c = best.get(c).edge.from) path.unshift(best.get(c).edge)
  return path
}

/** Minutes between trains at a given time of day (service is frequency-based, not fixed timetable). */
export function headwayAt(dayType, minute) {
  const bands = headways[dayType]
  const m = ((Math.round(minute) % 1440) + 1440) % 1440
  const hit = bands.find(([start, end]) => m >= start && m < end)
  if (hit) return { headway: hit[2], running: true }
  // outside service hours: estimate with the nearest band so the user still gets a figure
  return { headway: m < bands[0][0] ? bands[0][2] : bands.at(-1)[2], running: false }
}

export const serviceHours = dayType => {
  const b = headways[dayType]
  return { start: hm(b[0][0]), end: hm(b.at(-1)[1]) }
}

export function cardFare(tokenFare) {
  return Math.round(tokenFare * (1 - meta.discount_pct / 100))
}

/**
 * @param {string} fromCode  station code, e.g. "B21"
 * @param {string} toCode
 * @param {{dayType:'weekday'|'saturday'|'sunday', departMinute:number}} when
 */
export function planTrip(fromCode, toCode, when) {
  const { dayType, departMinute } = when
  const edges = findPath(fromCode, toCode)
  if (!edges.length) throw new Error(`No metro route between ${fromCode} and ${toCode}`)

  // split the path into legs, one per line
  const raw = []
  for (const e of edges) {
    const last = raw.at(-1)
    if (last && last.line === e.line) last.edges.push(e)
    else raw.push({ line: e.line, edges: [e] })
  }

  // walk the clock: wait for first train, ride, (change trains, ride)...
  const first = headwayAt(dayType, departMinute)
  const waitFirst = CONFIG.BOARDING_BUFFER_MIN + first.headway / 2
  let clock = departMinute + waitFirst
  let travel = 0
  const legs = []
  const interchanges = []

  raw.forEach((leg, i) => {
    if (i > 0) {
      const t = CONFIG.BOARDING_BUFFER_MIN + headwayAt(dayType, clock).headway / 2
      interchanges.push({
        station: stationByCode.get(leg.edges[0].from).name,
        from_line: lines[raw[i - 1].line].name,
        to_line: lines[leg.line].name,
        transfer_min: Math.round(t)
      })
      clock += t
      travel += t
    }
    const km = leg.edges.reduce((s, e) => s + e.km, 0)
    const stops = leg.edges.length
    const ride = (km / CONFIG.AVG_SPEED_KMH) * 60 + stops * CONFIG.DWELL_MIN_PER_STOP
    clock += ride
    travel += ride
    legs.push({
      line: leg.line,
      line_name: lines[leg.line].name,
      from: stationByCode.get(leg.edges[0].from).name,
      to: stationByCode.get(leg.edges.at(-1).to).name,
      stops,
      distance_km: round1(km),
      ride_min: Math.round(ride),
      stations: [leg.edges[0].from, ...leg.edges.map(e => e.to)].map(c => stationByCode.get(c).name)
    })
  })

  const tokenFare = fares[fromCode][toCode]
  const cardPrice = cardFare(tokenFare)

  return {
    time_min: Math.round(travel),                       // on the network: riding + changing trains
    wait_min: Math.round(waitFirst),                    // walk to platform + average wait for the first train
    total_with_wait_min: Math.round(waitFirst + travel),
    headway_min: first.headway,
    service_running: first.running,
    fare: { currency: meta.currency, token: tokenFare, smart_card: cardPrice, qr: cardPrice, discount_pct: meta.discount_pct },
    stops: edges.length,
    distance_km: round1(edges.reduce((s, e) => s + e.km, 0)),
    legs,
    interchanges
  }
}
