// Run with:  npm test      (or: node --test test/metro.test.js)
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { getJourney, listStations, resolveStation, MetroError } from '../src/index.js'
import { headwayAt } from '../src/planner.js'
import { stations, fares } from '../src/data.js'

const WEEKDAY_9 = { day: 'weekday', depart: '09:00' }
const journey = (a, b, o = WEEKDAY_9) => getJourney(a, b, o)
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

test('data: 52 stations, every pair has a fare, fares are symmetric and valid', () => {
  assert.equal(stations.length, 52)
  for (const a of stations) for (const b of stations) {
    assert.equal(fares[a.code][b.code], fares[b.code][a.code])
  }
  const allowed = new Set([10, 20, 30, 40, 50])
  for (const a of stations) for (const b of stations) assert.ok(allowed.has(fares[a.code][b.code]))
})

// Expected values come from the original project's own test-suite (test/fares.test.js)
test('fares: same values as the original project', () => {
  const cases = [
    ['LIC', 'Thousand Lights', 10, 8],
    ['Wimco Nagar Depot', 'Chennai International Airport', 50, 40],
    ['Koyambedu', 'Guindy', 30, 24],
    ['Koyambedu', 'Airport', 40, 32],
    ['Poonamallee Bypass', 'Poonamallee Bus Stand', 10, 8],
    ['Poonamallee Bypass', 'Porur Junction', 30, 24],
    ['Poonamallee Bypass', 'Vadapalani', 40, 32],
    ['Poonamallee Bypass', 'Airport', 50, 40]
  ]
  for (const [a, b, token, card] of cases) {
    const r = journey(a, b)
    assert.equal(r.fare.token, token, `${a} -> ${b} token`)
    assert.equal(r.fare.smart_card, card, `${a} -> ${b} smart card`)
    assert.equal(r.fare.qr, card)
  }
})

test('routing: interchanges are detected', () => {
  assert.deepEqual(journey('Guindy', 'Airport').interchanges, [])
  assert.deepEqual(journey('Koyambedu', 'Guindy').interchanges.map(i => i.station), ['Arignar Anna Alandur'])
  assert.deepEqual(
    journey('Poonamallee Bypass', 'Airport').interchanges.map(i => i.station),
    ['Vadapalani', 'Arignar Anna Alandur']
  )
})

test('routing: ties are broken by shortest distance, like CMRL (Wimco Depot -> Vadapalani = 28.8 km via MGR Central)', () => {
  const r = journey('Wimco Nagar Depot', 'Vadapalani')
  assert.equal(r.distance_km, 28.8)
  assert.equal(r.stops, 25)
  assert.deepEqual(r.interchanges.map(i => i.station), ['MGR Central'])
})

test('time: formula (35 km/h + 0.4 min per stop) and ordering sanity', () => {
  // Guindy -> Airport: 6.4 km, 4 stops => 6.4/35*60 + 4*0.4 = 12.57 -> 13
  assert.equal(journey('Guindy', 'Airport').time_min, 13)
  const near = journey('LIC', 'Thousand Lights').time_min
  const far = journey('Wimco Nagar Depot', 'Airport').time_min
  assert.ok(near >= 1 && near < far)
  assert.equal(far, 63)
})

test('time: reverse direction takes the same time', () => {
  assert.equal(journey('Guindy', 'Airport').time_min, journey('Airport', 'Guindy').time_min)
})

test('headways: day types and service hours', () => {
  assert.deepEqual(headwayAt('weekday', 9 * 60), { headway: 7, running: true })
  assert.deepEqual(headwayAt('weekday', 7 * 60 + 59), { headway: 6, running: true })
  assert.deepEqual(headwayAt('saturday', 9 * 60), { headway: 12, running: true })
  assert.deepEqual(headwayAt('sunday', 13 * 60), { headway: 14, running: true })
  assert.equal(headwayAt('weekday', 23 * 60 + 30).running, false)
  assert.equal(headwayAt('weekday', 2 * 60).running, false)
  assert.equal(journey('Guindy', 'Airport', { day: 'weekday', depart: '23:40' }).service_running, false)
})

test('resolver: names, aliases, codes, partial words, typos', () => {
  const ok = (text, name) => {
    const r = resolveStation(text)
    assert.equal(r.status, 'ok', text)
    assert.equal(r.station.name, name, text)
  }
  ok('Guindy', 'Guindy')
  ok('guindy', 'Guindy')
  ok('airport', 'Chennai International Airport')
  ok('central', 'MGR Central')
  ok('Chennai Central', 'MGR Central')
  ok('alandur', 'Arignar Anna Alandur')
  ok('B21', 'Guindy')
  ok('thousand', 'Thousand Lights')
  ok('Pachaiyappa\'s College', 'Pachaiyappas College')
  ok('AG DMS', 'AG-DMS')
  ok('gundy', 'Guindy')
  ok('Vadapalni', 'Vadapalani')
  ok('Puratchi Thalaivar Dr. M.G. Ramachandran Central', 'MGR Central')
  assert.equal(resolveStation('Anna Nagar').status, 'ambiguous')
  assert.equal(resolveStation('Marina Beach').status, 'none')
  assert.equal(resolveStation('').status, 'none')
})

test('errors: typed MetroError codes', () => {
  const code = fn => { try { fn() } catch (e) { assert.ok(e instanceof MetroError); return e.code } }
  assert.equal(code(() => getJourney('Guindy', 'Guindy')), 'SAME_STATION')
  assert.equal(code(() => getJourney('Anna Nagar', 'Guindy')), 'STATION_AMBIGUOUS')
  assert.equal(code(() => getJourney('Marina Beach', 'Guindy')), 'STATION_NOT_FOUND')
  assert.equal(code(() => getJourney('Guindy', 'Airport', { depart: '25:00' })), 'BAD_TIME')
  assert.equal(code(() => getJourney('Guindy', 'Airport', { day: 'funday' })), 'BAD_DAY')
})

test('listStations: 52 entries, 3 interchanges', () => {
  const l = listStations()
  assert.equal(l.length, 52)
  assert.deepEqual(l.filter(s => s.interchange).map(s => s.name).sort(), ['Arignar Anna Alandur', 'MGR Central', 'Vadapalani'])
})

// ---- the real command line ----
const cli = (...args) => spawnSync(process.execPath, ['metro.js', ...args], { cwd: root, encoding: 'utf8' })

test('cli: prints time and fare, exit code 0', () => {
  const r = cli('Guindy', 'Airport', '--depart', '09:00', '--day', 'weekday')
  assert.equal(r.status, 0)
  assert.match(r.stdout, /time\s+: 13 mins/)
  assert.match(r.stdout, /fare\s+: Rs 30/)
})

test('cli: "to" works without quotes; --json is valid JSON', () => {
  const r = cli('Wimco', 'Nagar', 'Depot', 'to', 'Airport', '--json', '--depart', '09:00', '--day', 'weekday')
  assert.equal(r.status, 0)
  const j = JSON.parse(r.stdout)
  assert.equal(j.ok, true)
  assert.equal(j.time, '63 mins')
  assert.equal(j.fare.token, 50)
})

test('cli: exit codes and JSON errors', () => {
  assert.equal(cli('Marina Beach', 'Guindy').status, 2)
  assert.equal(cli('Guindy', 'Guindy').status, 1)
  assert.equal(cli('--bogus').status, 1)
  const e = JSON.parse(cli('Anna Nagar', 'Guindy', '--json').stdout)
  assert.equal(e.ok, false)
  assert.equal(e.error.code, 'STATION_AMBIGUOUS')
})

test('cli: interactive mode reads from stdin and exits cleanly', () => {
  const r = spawnSync(process.execPath, ['metro.js', '--depart', '09:00', '--day', 'weekday'], {
    cwd: root, encoding: 'utf8', input: 'guindy\nairport\nexit\n', timeout: 10000
  })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /time\s+: 13 mins/)
})
