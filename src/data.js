// Loads data/metro.json once and builds the lookup tables the rest of the code needs.
import fs from 'node:fs'

const raw = JSON.parse(fs.readFileSync(new URL('../data/metro.json', import.meta.url), 'utf8'))

export const meta = raw.meta
export const stations = raw.stations
export const lines = raw.lines
export const aliases = raw.aliases
export const fares = raw.fares
export const headways = raw.headways

export const stationByCode = new Map(stations.map(s => [s.code, s]))

// graph: station code -> [{ to, km, line }]   (every line segment, both directions)
export const graph = new Map(stations.map(s => [s.code, []]))
for (const [lineKey, L] of Object.entries(lines)) {
  L.stations.slice(1).forEach((code, i) => {
    const prev = L.stations[i]
    const km = L.segments_km[i]
    graph.get(prev).push({ to: code, km, line: lineKey })
    graph.get(code).push({ to: prev, km, line: lineKey })
  })
}
