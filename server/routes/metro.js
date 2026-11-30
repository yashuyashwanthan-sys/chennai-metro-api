// /api/v1/* endpoints.
//
// These handlers do NOT calculate anything. They check the query string, call the
// existing engine (src/index.js) and wrap the result in JSON. The fare/time logic
// stays in one place - src/planner.js.

import { Router } from 'express'
import { getJourney as engineGetJourney, listStations as engineListStations } from '../../src/index.js'
import { ApiError } from '../errors.js'

const MAX_PARAM_LENGTH = 100 // longest station name is 31 characters; this just stops abuse

/**
 * Read one query parameter safely.
 * Express gives a string for ?a=1, an array for ?a=1&a=2 - we only accept a single string.
 */
function readParam(query, name, { required }) {
  const value = query[name]
  if (value === undefined) {
    if (required) throw new ApiError(400, 'MISSING_PARAMETER', `Missing required query parameter "${name}".`, { parameter: name })
    return undefined
  }
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_PARAMETER', `Query parameter "${name}" must be given once, as plain text.`, { parameter: name })
  }
  const text = value.trim()
  if (!text) {
    throw required
      ? new ApiError(400, 'MISSING_PARAMETER', `Query parameter "${name}" must not be empty.`, { parameter: name })
      : new ApiError(400, 'INVALID_PARAMETER', `Query parameter "${name}" must not be empty. Leave it out to use the default.`, { parameter: name })
  }
  if (text.length > MAX_PARAM_LENGTH) {
    throw new ApiError(400, 'INVALID_PARAMETER', `Query parameter "${name}" is too long (maximum ${MAX_PARAM_LENGTH} characters).`, { parameter: name })
  }
  return text
}

const methodNotAllowed = allowed => (req, res) => {
  res.set('Allow', allowed)
  throw new ApiError(405, 'METHOD_NOT_ALLOWED', `${req.method} is not allowed here. Use: ${allowed}.`)
}

/** @param {{getJourney?: Function, listStations?: Function}} [engine]  overridable so tests can simulate failures */
export function createMetroRouter({ getJourney = engineGetJourney, listStations = engineListStations } = {}) {
  const router = Router()

  // GET /api/v1/stations
  router.get('/stations', (req, res) => {
    const stations = listStations()
    res.set('Cache-Control', 'public, max-age=3600') // the station list rarely changes
    res.json({ ok: true, data: stations, meta: { count: stations.length } })
  })
  router.all('/stations', methodNotAllowed('GET, HEAD, OPTIONS'))

  // GET /api/v1/journey?from=Guindy&to=Airport[&depart=09:00][&day=weekday]
  router.get('/journey', (req, res) => {
    const from = readParam(req.query, 'from', { required: true })
    const to = readParam(req.query, 'to', { required: true })
    const depart = readParam(req.query, 'depart', { required: false })
    const day = readParam(req.query, 'day', { required: false })

    // Engine errors (STATION_NOT_FOUND, BAD_TIME ...) are thrown and turned into JSON by the error handler.
    const journey = getJourney(from, to, { depart, day })

    res.set('Cache-Control', 'no-store') // the default departure time is "now"
    res.json({ ok: true, data: journey })
  })
  router.all('/journey', methodNotAllowed('GET, HEAD, OPTIONS'))

  return router
}
