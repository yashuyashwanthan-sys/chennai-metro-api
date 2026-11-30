// One place that decides how every error looks to API users.
//
// Every error response has this shape (and never contains a stack trace):
//   { "ok": false, "error": { "code": "STATION_NOT_FOUND", "message": "...", "details": { ... } } }

import { MetroError } from '../src/index.js'

// HTTP status for each error code coming from the calculation engine (src/index.js)
export const METRO_ERROR_STATUS = {
  STATION_NOT_FOUND: 404,
  STATION_AMBIGUOUS: 400,
  SAME_STATION: 400,
  BAD_TIME: 400,
  BAD_DAY: 400
}

export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

/** Turn an engine MetroError into an ApiError. Returns null if it is some other kind of error. */
export function fromMetroError(err) {
  if (!(err instanceof MetroError)) return null
  return new ApiError(METRO_ERROR_STATUS[err.code] ?? 400, err.code, err.message, err.details)
}

export function errorBody(err) {
  const error = { code: err.code, message: err.message }
  if (err.details && Object.keys(err.details).length) error.details = err.details
  return { ok: false, error }
}
