#!/usr/bin/env node
/**
 * Rebuilds data/metro.json from the ORIGINAL Chennai Transit project.
 *
 *   node tools/extract_metro_data.mjs <original-project-dir>
 *
 * Reads  <dir>/server/fares.json  (CMRL stations, fare matrix, aliases)
 *        <dir>/server/data.json   (CMRL headway bands from the GTFS feed)
 * Writes data/metro.json          (metro-only, no bus data, no UI)
 *
 * You normally never need to run this - data/metro.json is already included.
 * It is kept so you can see exactly where every number came from, and re-run
 * it if the original project's data is ever updated.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const srcDir = process.argv[2]
if (!srcDir) {
  console.error('usage: node tools/extract_metro_data.mjs <original-project-dir>')
  process.exit(1)
}
const outFile = path.join(here, '..', 'data', 'metro.json')
const readJson = f => JSON.parse(fs.readFileSync(path.join(srcDir, f), 'utf8'))

const F = readJson('server/fares.json').metro
const G = readJson('server/data.json')

// ---------- stations ----------
const LINE_KEY = { 'Blue Line': 'blue', 'Green Line': 'green', 'Yellow Line (Phase 2)': 'yellow' }
const stations = F.stations.map(s => ({
  code: s.code,
  name: s.name,
  lines: s.lines.map(l => LINE_KEY[l] ?? (() => { throw new Error('unknown line ' + l) })()),
  lat: s.lat,
  lon: s.lon
}))
const nameOf = Object.fromEntries(stations.map(s => [s.code, s.name]))
const codeOf = Object.fromEntries(stations.map(s => [s.name, s.code]))

// ---------- line order (stations in running order) ----------
const greenOnly = stations.filter(s => s.code.startsWith('G')).map(s => s.code)
const LINE_ORDER = {
  blue: stations.filter(s => s.code.startsWith('B')).map(s => s.code),
  // Green Line starts at MGR Central (B12) and passes Alandur (B22) before St. Thomas Mount (G17)
  green: ['B12', ...greenOnly.slice(0, greenOnly.indexOf('G17')), 'B22', 'G17'],
  // Yellow Line (Phase 2) runs Poonamallee Bypass -> Porur Junction -> Vadapalani (G13)
  yellow: [...stations.filter(s => s.code.startsWith('Y')).map(s => s.code), 'G13']
}
const D = F.stationDistanceMatrix
const lines = {}
for (const [key, name] of [['blue', 'Blue Line'], ['green', 'Green Line'], ['yellow', 'Yellow Line (Phase 2)']]) {
  const seq = LINE_ORDER[key]
  lines[key] = {
    name,
    stations: seq,
    segments_km: seq.slice(1).map((c, i) => D[nameOf[seq[i]]][nameOf[c]])
  }
}

// ---------- integrity check: our line graph must reproduce CMRL's own matrices ----------
{
  const adj = {}
  for (const L of Object.values(lines)) {
    L.stations.slice(1).forEach((c, i) => {
      const a = L.stations[i], km = L.segments_km[i]
      ;(adj[a] ??= []).push([c, km])
      ;(adj[c] ??= []).push([a, km])
    })
  }
  const H = F.stationHopMatrix
  let checked = 0
  for (const s of stations) {
    const best = { [s.code]: [0, 0] }, todo = new Set([s.code])
    while (todo.size) {
      let x = null
      for (const c of todo) if (x === null || best[c][0] < best[x][0]) x = c
      todo.delete(x)
      for (const [y, w] of adj[x]) {
        const cand = [Math.round((best[x][0] + w) * 1e6) / 1e6, best[x][1] + 1]
        if (!best[y] || cand[0] < best[y][0] || (cand[0] === best[y][0] && cand[1] < best[y][1])) {
          best[y] = cand; todo.add(y)
        }
      }
    }
    for (const t of stations) {
      const [km, hops] = best[t.code]
      if (hops !== H[s.name][t.name] || Math.abs(km - D[s.name][t.name]) > 0.051) {
        throw new Error(`Line graph disagrees with CMRL matrix for ${s.name} -> ${t.name}`)
      }
      checked++
    }
  }
  console.log(`integrity check OK: line graph reproduces all ${checked} official distance/hop pairs`)
}

// ---------- fares (token fare by station code) ----------
const fares = {}
for (const a of stations) {
  fares[a.code] = {}
  for (const b of stations) fares[a.code][b.code] = F.stationFareMatrix[a.name][b.name]
}

// ---------- aliases (normalised text -> station code) ----------
const aliases = {}
for (const [alias, target] of Object.entries(F.aliases)) {
  if (!codeOf[target]) throw new Error(`alias target not a station: ${target}`)
  aliases[alias] = codeOf[target]
}

// ---------- headways (minutes between trains) ----------
// The GTFS feed has 3 CMRL route ids x 2 directions. Verify they are all identical,
// so a single table can serve every line.
const byKey = {}
for (const [rid, svc, dir, start, end, hw] of G.m.bands) {
  const t = (byKey[`${rid}|${dir}`] ??= {})
  ;(t[svc] ??= []).push([start, end, hw])
}
const tables = Object.values(byKey).map(t => JSON.stringify(t))
if (new Set(tables).size !== 1) throw new Error('CMRL headway tables differ between routes/directions')
const headways = JSON.parse(tables[0])
for (const v of Object.values(headways)) v.sort((x, y) => x[0] - y[0])

const out = {
  meta: {
    extracted_from: 'chennai-transit-official-fares.zip (server/fares.json + server/data.json)',
    currency: 'INR',
    fare_table_updated: F.sourceUpdated,
    fare_source: F.source,
    fare_source_url: F.sourceUrl,
    fare_source_pdf: F.sourcePdfUrl,
    gtfs_feed_version: G.v,
    phase2_inaugurated: F.phase2Inaugurated,
    discount_pct: F.smartCardDiscountPct,
    fare_slabs: F.slabDetails,
    passes: F.passes,
    note: F.note
  },
  stations,
  lines,
  aliases,
  fares,
  headways
}
fs.mkdirSync(path.dirname(outFile), { recursive: true })
fs.writeFileSync(outFile, JSON.stringify(out))
console.log(`wrote ${path.relative(process.cwd(), outFile)}: ${stations.length} stations, ${Object.keys(lines).length} lines, ${Object.keys(aliases).length} aliases`)
