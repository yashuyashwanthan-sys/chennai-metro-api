
import pkg from '../package.json' with { type: 'json' }
import express from 'express'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import { createMetroRouter } from './routes/metro.js'
import { loadServerConfig } from './config.js'
import { ApiError, errorBody, fromMetroError } from './errors.js'

// OpenAPI documentation
const openApiDocument = {
  openapi: '3.0.3',

  info: {
    title: 'Chennai Metro API',
    description: 'REST API for Chennai Metro station information and journey planning.',
    version: '1.0.0'
  },

  servers: [
    {
      url: 'https://chennai-metro-api.yashuyashwanthan4.workers.dev',
      description: 'Live Cloudflare API'
    }
  ],

  paths: {
    '/health': {
      get: {
        summary: 'Check API health',
        description: 'Checks whether the Chennai Metro API is running.',
        responses: {
          '200': {
            description: 'API is running successfully'
          }
        }
      }
    },

    '/api/v1/stations': {
      get: {
        summary: 'Get all metro stations',
        description: 'Returns the list of Chennai Metro stations.',
        responses: {
          '200': {
            description: 'Successfully retrieved metro stations'
          }
        }
      }
    },

    '/api/v1/journey': {
      get: {
        summary: 'Plan a metro journey',
        description: 'Calculates a journey between two metro stations.',

        parameters: [
          {
            name: 'from',
            in: 'query',
            required: true,
            description: 'Starting metro station',
            schema: { type: 'string' },
            example: 'Guindy'
          },
          {
            name: 'to',
            in: 'query',
            required: true,
            description: 'Destination metro station',
            schema: { type: 'string' },
            example: 'Airport'
          },
          {
            name: 'depart',
            in: 'query',
            required: false,
            description: 'Optional departure time in HH:MM format',
            schema: { type: 'string' },
            example: '09:00'
          },
          {
            name: 'day',
            in: 'query',
            required: false,
            description: 'Optional service day type',
            schema: {
              type: 'string',
              enum: ['weekday', 'saturday', 'sunday']
            },
            example: 'weekday'
          }
        ],

        responses: {
          '200': {
            description: 'Journey calculated successfully'
          },
          '400': {
            description: 'Invalid or missing station information'
          },
          '404': {
            description: 'Station not found'
          }
        }
      }
    }
  }
}

/**
 * @param {ReturnType<typeof loadServerConfig>} [config]
 * @param {{getJourney?: Function, listStations?: Function}} [engine]
 */
export function createApp(config = loadServerConfig(), engine = {}, cloudflareRateLimitMiddleware = null) {
  const app = express()

  app.disable('x-powered-by')
  app.set('trust proxy', config.trustProxy)

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })

  // CORS configuration
  app.use(cors({
    origin: config.corsOrigins,
    methods: ['GET', 'HEAD', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept'],
    exposedHeaders: ['RateLimit', 'RateLimit-Policy', 'Retry-After'],
    maxAge: 600
  }))

  // OpenAPI specification endpoint
  app.get('/openapi.json', (req, res) => {
    res.json(openApiDocument)
  })

  // Public Swagger UI page using CDN
  app.get('/docs', (req, res) => {
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Chennai Metro API Documentation</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css">
  <style>
    body {
      margin: 0;
      background: #fafafa;
    }
    .topbar {
      display: none;
    }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>

  <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
  <script>
    window.onload = function () {
      window.ui = SwaggerUIBundle({
        url: '/openapi.json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [
          SwaggerUIBundle.presets.apis
        ],
        layout: 'BaseLayout'
      })
    }
  </script>
</body>
</html>`)
  })

  // Health check
  app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store')
    res.json({
      ok: true,
      status: 'ok',
      service: pkg.name,
      version: pkg.version,
      uptime_seconds: typeof process.uptime === 'function' ? Math.round(process.uptime()) : 0,
      time: new Date().toISOString()
    })
  })

  // API landing page
  app.get('/', (req, res) => {
    res.json({
      ok: true,
      data: {
        service: 'Chennai Metro Fare & Journey API',
        version: pkg.version,
        endpoints: [
          'GET /health',
          'GET /openapi.json',
          'GET /docs',
          'GET /api/v1/stations',
          'GET /api/v1/journey?from=Guindy&to=Airport[&depart=09:00][&day=weekday|saturday|sunday]'
        ]
      }
    })
  })

  // API rate limiter
  app.use('/api', cloudflareRateLimitMiddleware ?? rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: config.rateLimit.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json(errorBody(new ApiError(
        429,
        'RATE_LIMITED',
        'Too many requests. Please wait a little and try again.'
      )))
    }
  }))

  app.use('/api/v1', createMetroRouter(engine))

  // Unknown routes
  app.use((req, res, next) => {
    next(new ApiError(404, 'ROUTE_NOT_FOUND', `No such endpoint: ${req.method} ${req.path}`))
  })

  // Central error handler
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)

    const known = err instanceof ApiError ? err : fromMetroError(err)
    if (known) return res.status(known.status).json(errorBody(known))

    if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json(errorBody(new ApiError(
        err.status,
        'BAD_REQUEST',
        'The request could not be understood.'
      )))
    }

    console.error(`[${new Date().toISOString()}] Unhandled error on ${req.method} ${req.path}:`, err)

    res.status(500).json(errorBody(new ApiError(
      500,
      'INTERNAL_ERROR',
      'Something went wrong on the server. Please try again later.'
    )))
  })

  return app
}
