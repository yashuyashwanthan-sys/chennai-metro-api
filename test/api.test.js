// API tests. They start the real Express app on a random free port and send real HTTP requests.
// Run with:  npm run test:api     (or all tests: npm test)
import test from 'node:test'
import assert from 'node:assert/strict'

import { createApp } from '../server/app.js'
import { loadServerConfig } from '../server/config.js'
import { getJourney, listStations } from '../src/index.js'

const DEFAULTS = loadServerConfig({}) // no environment variables: all defaults

/** Start the app, run the test body with its base URL, then shut everything down. */
async function withServer(body, { config = {}, engine = {} } = {}) {
  const app = createApp({ ...DEFAULTS, ...config }, engine)
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  try {
    await body(`http://127.0.0.1:${server.address().port}`)
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
}

async function get(base, path, init) {
  const res = await fetch(base + path, init)
  const text = await res.text()
  return { status: res.status, headers: res.headers, text, body: text ? JSON.parse(text) : null }
}

const JOURNEY = '/api/v1/journey'
const FIXED = 'depart=09:00&day=weekday' // fixed time so results never depend on the clock

function assertError(res, status, code) {
  assert.equal(res.status, status, res.text)
  assert.match(res.headers.get('content-type'), /application\/json/)
  assert.equal(res.body.ok, false)
  assert.equal(res.body.error.code, code)
  assert.equal(typeof res.body.error.message, 'string')
  assert.ok(!('stack' in res.body.error))
  assert.ok(!/\n\s+at\s/.test(res.text), 'response must not contain a stack trace')
}

// ------------------------------------------------------------------ health

test('GET /health: server is running', () => withServer(async base => {
  const r = await get(base, '/health')
  assert.equal(r.status, 200)
  assert.match(r.headers.get('content-type'), /application\/json/)
  assert.equal(r.body.ok, true)
  assert.equal(r.body.status, 'ok')
  assert.equal(typeof r.body.version, 'string')
  assert.equal(typeof r.body.uptime_seconds, 'number')
  assert.ok(!Number.isNaN(Date.parse(r.body.time)))
}))

// ------------------------------------------------------------------ stations

test('GET /api/v1/stations: all 52 stations from listStations()', () => withServer(async base => {
  const r = await get(base, '/api/v1/stations')
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  assert.equal(r.body.meta.count, 52)
  assert.equal(r.body.data.length, 52)
  assert.deepEqual(r.body.data, listStations()) // exactly what the engine returns
  const guindy = r.body.data.find(s => s.name === 'Guindy')
  assert.deepEqual(guindy, { code: 'B21', name: 'Guindy', lines: ['Blue Line'], interchange: false })
  const interchanges = r.body.data.filter(s => s.interchange).map(s => s.name).sort()
  assert.deepEqual(interchanges, ['Arignar Anna Alandur', 'MGR Central', 'Vadapalani'])
}))

// ------------------------------------------------------------------ journey: success

test('GET /api/v1/journey: successful calculation', () => withServer(async base => {
  const r = await get(base, `${JOURNEY}?from=Guindy&to=Airport&${FIXED}`)
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  const d = r.body.data
  assert.equal(d.from.station, 'Guindy')
  assert.equal(d.to.station, 'Chennai International Airport')
  assert.equal(d.time_min, 13)
  assert.deepEqual(d.fare, { currency: 'INR', token: 30, smart_card: 24, qr: 24, discount_pct: 20 })
  assert.equal(d.distance_km, 6.4)
  assert.equal(d.stops, 4)
  assert.deepEqual(d.legs.map(l => l.line_name), ['Blue Line'])
  assert.deepEqual(d.interchanges, [])
  assert.equal(d.wait_min, 7)
  assert.equal(d.estimated, true)
  assert.equal(d.fare_table_updated, '2026-10-09')
  assert.equal(r.headers.get('cache-control'), 'no-store')
}))

test('journey: the API returns exactly what getJourney() returns (no duplicated logic)', () => withServer(async base => {
  for (const [from, to] of [['Guindy', 'Airport'], ['Koyambedu', 'Airport'], ['Poonamallee Bypass', 'Airport'], ['Wimco Nagar Depot', 'Vadapalani']]) {
    const r = await get(base, `${JOURNEY}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&${FIXED}`)
    assert.deepEqual(r.body.data, getJourney(from, to, { depart: '09:00', day: 'weekday' }), `${from} -> ${to}`)
  }
}))

test('journey: interchange trip reports the change station and fare', () => withServer(async base => {
  const r = await get(base, `${JOURNEY}?from=Koyambedu&to=Airport&${FIXED}`)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.fare.token, 40)
  assert.equal(r.body.data.fare.smart_card, 32)
  assert.deepEqual(r.body.data.interchanges.map(i => i.station), ['Arignar Anna Alandur'])
  assert.deepEqual(r.body.data.legs.map(l => l.line_name), ['Green Line', 'Blue Line'])
}))

test('journey: aliases, station codes and typos are understood; depart/day are optional', () => withServer(async base => {
  let r = await get(base, `${JOURNEY}?from=gundy&to=airport&${FIXED}`)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.from.station, 'Guindy')
  assert.equal(r.body.data.from.matched, 'fuzzy')

  r = await get(base, `${JOURNEY}?from=B21&to=central&${FIXED}`)
  assert.equal(r.body.data.to.station, 'MGR Central')

  r = await get(base, `${JOURNEY}?from=Guindy&to=Airport`) // no depart/day => "now"
  assert.equal(r.status, 200)
  assert.equal(r.body.data.depart.assumed_now, true)
}))

// ------------------------------------------------------------------ journey: errors from the engine

test('journey: invalid station -> 404 STATION_NOT_FOUND (with suggestions)', () => withServer(async base => {
  let r = await get(base, `${JOURNEY}?from=Marina%20Beach&to=Guindy`)
  assertError(r, 404, 'STATION_NOT_FOUND')
  assert.equal(r.body.error.details.which, 'from')

  r = await get(base, `${JOURNEY}?from=Guindy&to=Egmoor`)
  assertError(r, 404, 'STATION_NOT_FOUND')
  assert.equal(r.body.error.details.which, 'to')
  assert.deepEqual(r.body.error.details.suggestions, ['Egmore'])
}))

test('journey: ambiguous station -> 400 STATION_AMBIGUOUS (with candidates)', () => withServer(async base => {
  const r = await get(base, `${JOURNEY}?from=Anna%20Nagar&to=Guindy`)
  assertError(r, 400, 'STATION_AMBIGUOUS')
  assert.deepEqual(r.body.error.details.candidates, ['Anna Nagar East', 'Anna Nagar Tower'])
}))

test('journey: same start and destination -> 400 SAME_STATION', () => withServer(async base => {
  assertError(await get(base, `${JOURNEY}?from=Guindy&to=guindy`), 400, 'SAME_STATION')
}))

test('journey: invalid departure time -> 400 BAD_TIME', () => withServer(async base => {
  for (const depart of ['25:99', '9', 'noon', '24:00', '12:60']) {
    assertError(await get(base, `${JOURNEY}?from=Guindy&to=Airport&depart=${encodeURIComponent(depart)}`), 400, 'BAD_TIME')
  }
}))

test('journey: invalid day -> 400 BAD_DAY', () => withServer(async base => {
  assertError(await get(base, `${JOURNEY}?from=Guindy&to=Airport&day=funday`), 400, 'BAD_DAY')
}))

test('journey: valid day values are accepted', () => withServer(async base => {
  for (const day of ['weekday', 'saturday', 'sunday', 'Sat', 'MONDAY']) {
    const r = await get(base, `${JOURNEY}?from=Guindy&to=Airport&depart=09:00&day=${day}`)
    assert.equal(r.status, 200, day)
  }
}))

// ------------------------------------------------------------------ journey: input validation

test('journey: missing parameters -> 400 MISSING_PARAMETER', () => withServer(async base => {
  let r = await get(base, JOURNEY)
  assertError(r, 400, 'MISSING_PARAMETER')
  assert.equal(r.body.error.details.parameter, 'from')

  r = await get(base, `${JOURNEY}?from=Guindy`)
  assertError(r, 400, 'MISSING_PARAMETER')
  assert.equal(r.body.error.details.parameter, 'to')

  r = await get(base, `${JOURNEY}?to=Guindy`)
  assert.equal(r.body.error.details.parameter, 'from')

  assertError(await get(base, `${JOURNEY}?from=&to=Guindy`), 400, 'MISSING_PARAMETER')
  assertError(await get(base, `${JOURNEY}?from=%20%20&to=Guindy`), 400, 'MISSING_PARAMETER')
}))

test('journey: invalid parameter shapes -> 400 INVALID_PARAMETER', () => withServer(async base => {
  assertError(await get(base, `${JOURNEY}?from=Guindy&from=Egmore&to=Airport`), 400, 'INVALID_PARAMETER') // repeated
  assertError(await get(base, `${JOURNEY}?from=${'a'.repeat(101)}&to=Airport`), 400, 'INVALID_PARAMETER') // too long
  assertError(await get(base, `${JOURNEY}?from=Guindy&to=Airport&depart=`), 400, 'INVALID_PARAMETER') // empty optional
  assertError(await get(base, `${JOURNEY}?from[a]=1&to=Airport`), 400, 'MISSING_PARAMETER') // not treated as "from"
}))

test('journey: malformed percent-encoding in the query never crashes the server', () => withServer(async base => {
  const r = await get(base, `${JOURNEY}?from=%E0%A4%A&to=Guindy`)
  assert.ok(r.status >= 400 && r.status < 500, String(r.status))
  assert.equal(r.body.ok, false)
}))

// ------------------------------------------------------------------ routes and methods

test('invalid routes -> 404 ROUTE_NOT_FOUND (JSON, not HTML)', () => withServer(async base => {
  assertError(await get(base, '/nope'), 404, 'ROUTE_NOT_FOUND')
  assertError(await get(base, '/api/v1/nope'), 404, 'ROUTE_NOT_FOUND')
  assertError(await get(base, '/api/v2/journey?from=Guindy&to=Airport'), 404, 'ROUTE_NOT_FOUND')
  assertError(await get(base, '/%E0%A4%A'), 404, 'ROUTE_NOT_FOUND') // malformed path
}))

test('wrong HTTP method -> 405 METHOD_NOT_ALLOWED with Allow header', () => withServer(async base => {
  const r = await get(base, `${JOURNEY}?from=Guindy&to=Airport`, { method: 'POST' })
  assertError(r, 405, 'METHOD_NOT_ALLOWED')
  assert.match(r.headers.get('allow'), /GET/)
  assertError(await get(base, '/api/v1/stations', { method: 'DELETE' }), 405, 'METHOD_NOT_ALLOWED')
}))

test('GET / returns a small JSON description of the API', () => withServer(async base => {
  const r = await get(base, '/')
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
  assert.ok(r.body.data.endpoints.some(e => e.includes('/api/v1/journey')))
}))

test('HEAD requests work', () => withServer(async base => {
  const res = await fetch(`${base}/api/v1/stations`, { method: 'HEAD' })
  assert.equal(res.status, 200)
}))

// ------------------------------------------------------------------ internal errors

test('internal errors -> 500 INTERNAL_ERROR with NO internal details; details only go to the server log', async () => {
  const logged = []
  const original = console.error
  console.error = (...args) => logged.push(args)
  try {
    await withServer(async base => {
      const r = await get(base, `${JOURNEY}?from=Guindy&to=Airport`)
      assertError(r, 500, 'INTERNAL_ERROR')
      assert.ok(!r.text.includes('SECRET'), 'internal message leaked')
      assert.ok(!r.text.includes('C:\\private'), 'internal path leaked')
    }, { engine: { getJourney: () => { throw new Error('SECRET failure in C:\\private\\db.js') } } })
  } finally {
    console.error = original
  }
  assert.equal(logged.length, 1, 'the error should be logged once on the server')
  assert.match(String(logged[0].at(-1)?.message), /SECRET/)
})

// ------------------------------------------------------------------ CORS

test('CORS: open to all origins by default, including preflight', () => withServer(async base => {
  let res = await fetch(`${base}/api/v1/stations`, { headers: { Origin: 'https://example.com' } })
  assert.equal(res.headers.get('access-control-allow-origin'), '*')

  res = await fetch(`${base}${JOURNEY}`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'GET' }
  })
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
  assert.match(res.headers.get('access-control-allow-methods'), /GET/)
}))

test('CORS: can be restricted to chosen websites', () => withServer(async base => {
  let res = await fetch(`${base}/api/v1/stations`, { headers: { Origin: 'https://app.example.com' } })
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://app.example.com')

  res = await fetch(`${base}/api/v1/stations`, { headers: { Origin: 'https://evil.example.org' } })
  assert.equal(res.headers.get('access-control-allow-origin'), null)
  assert.equal(res.status, 200) // CORS is enforced by browsers; the response itself is unchanged
}, { config: { corsOrigins: ['https://app.example.com'] } }))

test('CORS headers are present on error responses too (so browsers can read them)', () => withServer(async base => {
  const res = await fetch(`${base}/nope`, { headers: { Origin: 'https://example.com' } })
  assert.equal(res.status, 404)
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
}))

// ------------------------------------------------------------------ rate limiting

test('rate limit: 429 RATE_LIMITED after the limit; /health is never limited', () => withServer(async base => {
  for (let i = 0; i < 3; i++) {
    const ok = await get(base, '/api/v1/stations')
    assert.equal(ok.status, 200)
    assert.ok(ok.headers.get('ratelimit'), 'RateLimit header expected')
  }
  const limited = await get(base, '/api/v1/stations', { headers: { Origin: 'https://example.com' } })
  assertError(limited, 429, 'RATE_LIMITED')
  assert.ok(limited.headers.get('retry-after'))
  assert.equal(limited.headers.get('access-control-allow-origin'), '*')

  assert.equal((await get(base, '/health')).status, 200)
}, { config: { rateLimit: { windowMs: 60_000, max: 3 } } }))

// ------------------------------------------------------------------ configuration

test('config: defaults and environment overrides', () => {
  const d = loadServerConfig({})
  assert.equal(d.port, 3000)
  assert.equal(d.host, '0.0.0.0')
  assert.equal(d.corsOrigins, '*')
  assert.equal(d.rateLimit.max, 60)
  assert.equal(d.rateLimit.windowMs, 60_000)
  assert.equal(d.trustProxy, false)

  assert.equal(loadServerConfig({ NODE_ENV: 'production' }).trustProxy, 1)
  assert.equal(loadServerConfig({ NODE_ENV: 'production', TRUST_PROXY: '2' }).trustProxy, 2)
  assert.equal(loadServerConfig({ PORT: '10000' }).port, 10000) // what a hosting platform sets
  assert.deepEqual(
    loadServerConfig({ CORS_ORIGINS: 'https://a.com, https://b.com ' }).corsOrigins,
    ['https://a.com', 'https://b.com']
  )
  const custom = loadServerConfig({ RATE_LIMIT_MAX: '5', RATE_LIMIT_WINDOW_SECONDS: '10' })
  assert.equal(custom.rateLimit.max, 5)
  assert.equal(custom.rateLimit.windowMs, 10_000)
  assert.equal(loadServerConfig({ RATE_LIMIT_MAX: 'abc', PORT: 'xyz' }).rateLimit.max, 60) // junk -> default
  assert.equal(loadServerConfig({ PORT: 'xyz' }).port, 3000)
})

// ------------------------------------------------------------------ the real server.js process

import { spawn, spawnSync } from 'node:child_process'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const projectRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Ask the OS for a free port number. */
const freePort = () => new Promise(resolve => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address()
    s.close(() => resolve(port))
  })
})

// Linux/macOS (and Render): the test sends a real SIGTERM to server.js.
// Windows has no POSIX signals - kill('SIGTERM') there terminates the process abruptly and the
// shutdown handler never runs - so the test asks the real server.js to shut down through an IPC
// message instead (test/helpers/server-ipc-shutdown.mjs), which triggers the same SIGTERM handler.
// METRO_TEST_SHUTDOWN=ipc forces the IPC route on any platform.
const useIpcShutdown = process.platform === 'win32' || process.env.METRO_TEST_SHUTDOWN === 'ipc'

test('server.js: starts on the PORT given by the host, serves requests, exits cleanly on SIGTERM', async () => {
  const port = await freePort()
  const script = useIpcShutdown ? 'test/helpers/server-ipc-shutdown.mjs' : 'server.js'
  const child = spawn(process.execPath, [script], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(port), NODE_ENV: 'production' },
    stdio: useIpcShutdown ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe']
  })
  let output = ''
  child.stdout.on('data', d => (output += d))
  child.stderr.on('data', d => (output += d))
  // 'close' (not 'exit') so all output has been read before we inspect it
  const closed = new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal })))
  try {
    // wait until it says it is listening (max ~10 s)
    for (let i = 0; i < 100 && !output.includes('listening on'); i++) await new Promise(r => setTimeout(r, 100))
    assert.match(output, new RegExp(`listening on 0\\.0\\.0\\.0:${port}`))
    const r = await get(`http://127.0.0.1:${port}`, '/health')
    assert.equal(r.status, 200)
  } finally {
    if (useIpcShutdown) {
      if (child.connected) child.send('shutdown')
    } else {
      child.kill('SIGTERM')
    }
  }
  // If the shutdown handler is broken the process never exits: fail after 15 s instead of hanging.
  let timer
  const timedOut = new Promise(resolve => {
    timer = setTimeout(() => { child.kill('SIGKILL'); resolve('timeout') }, 15_000)
  })
  const result = await Promise.race([closed, timedOut])
  clearTimeout(timer)
  assert.notEqual(result, 'timeout', 'server did not shut down within 15 s after SIGTERM')
  const { code, signal } = result
  assert.equal(signal, null, `process must not be killed by a signal (got ${signal})`)
  assert.equal(code, 0, 'should shut down cleanly (exit code 0) on SIGTERM')
  assert.match(output, /SIGTERM received, shutting down/, 'the production shutdown handler must have run')
})

test('server.js: port already in use -> friendly message and exit code 1 (no crash trace)', async () => {
  const app = createApp({ ...DEFAULTS })
  const blocker = await new Promise(resolve => { const s = app.listen(0, '0.0.0.0', () => resolve(s)) })
  try {
    const r = spawnSync(process.execPath, ['server.js'], {
      cwd: projectRoot,
      env: { ...process.env, PORT: String(blocker.address().port) },
      encoding: 'utf8',
      timeout: 15000
    })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /already in use/)
    assert.ok(!/TypeError|at .*\(.*:\d+:\d+\)/.test(r.stderr), 'no stack trace expected:\n' + r.stderr)
  } finally {
    blocker.closeAllConnections()
    await new Promise(resolve => blocker.close(resolve))
  }
})
