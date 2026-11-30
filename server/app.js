// Builds the Express app. It does not start listening - server.js does that - so the
// tests can start it on a random port.

import fs from 'node:fs'
import express from 'express'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import { createMetroRouter } from './routes/metro.js'
import { loadServerConfig } from './config.js'
import { ApiError, errorBody, fromMetroError } from './errors.js'

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

/**
 * @param {ReturnType<typeof loadServerConfig>} [config]
 * @param {{getJourney?: Function, listStations?: Function}} [engine]  only used by tests
 */
export function createApp(config = loadServerConfig(), engine = {}) {
  const app = express()

  app.disable('x-powered-by')
  app.set('trust proxy', config.trustProxy)

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })

  // CORS is for websites (browsers). Native Android/iOS apps are not affected by it.
  app.use(cors({
    origin: config.corsOrigins,
    methods: ['GET', 'HEAD', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept'],
    exposedHeaders: ['RateLimit', 'RateLimit-Policy', 'Retry-After'],
    maxAge: 600
  }))

  // ---- health check (not rate limited, so hosting platforms can poll it freely) ----
  app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store')
    res.json({
      ok: true,
      status: 'ok',
      service: pkg.name,
      version: pkg.version,
      uptime_seconds: Math.round(process.uptime()),
      time: new Date().toISOString()
    })
  })

  // ---- friendly landing response for the bare URL ----
  app.get('/', (req, res) => {
    res.json({
      ok: true,
      data: {
        service: 'Chennai Metro Fare & Journey API',
        version: pkg.version,
        endpoints: [
          'GET /health',
          'GET /api/v1/stations',
          'GET /api/v1/journey?from=Guindy&to=Airport[&depart=09:00][&day=weekday|saturday|sunday]'
        ]
      }
    })
  })

  // ---- the real API, rate limited per IP ----
  app.use('/api', rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: config.rateLimit.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json(errorBody(new ApiError(
        429, 'RATE_LIMITED', 'Too many requests. Please wait a little and try again.'
      )))
    }
  }))
  app.use('/api/v1', createMetroRouter(engine))

  // ---- anything else ----
  app.use((req, res, next) => {
    next(new ApiError(404, 'ROUTE_NOT_FOUND', `No such endpoint: ${req.method} ${req.path}`))
  })

  // Express recognises an error handler by its four parameters - keep all four.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)

    const known = err instanceof ApiError ? err : fromMetroError(err)
    if (known) return res.status(known.status).json(errorBody(known))

    // 4xx raised by Express itself (for example a malformed %-escape in the URL)
    if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json(errorBody(new ApiError(err.status, 'BAD_REQUEST', 'The request could not be understood.')))
    }

    // Anything unexpected: the details go to the server log ONLY, never to the caller.
    console.error(`[${new Date().toISOString()}] Unhandled error on ${req.method} ${req.path}:`, err)
    res.status(500).json(errorBody(new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong on the server. Please try again later.')))
  })

  return app
}
