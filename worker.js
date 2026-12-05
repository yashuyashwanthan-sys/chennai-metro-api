// Cloudflare Workers entry point for the existing Express API.
// The regular Node.js server (server.js) keeps using express-rate-limit.
import { env } from 'cloudflare:workers'
import { httpServerHandler } from 'cloudflare:node'
import { createApp } from './server/app.js'
import { loadServerConfig } from './server/config.js'
import { ApiError, errorBody } from './server/errors.js'

// Cloudflare's native Rate Limiting binding avoids the background timer used by
// express-rate-limit's in-memory store, which Workers cannot create at startup.
const cloudflareRateLimitMiddleware = async (req, res, next) => {
  try {
    const ip = req.headers['cf-connecting-ip'] || req.ip || 'unknown'
    const { success } = await env.METRO_API_LIMITER.limit({ key: ip })

    if (!success) {
      return res.status(429).json(errorBody(new ApiError(
        429, 'RATE_LIMITED', 'Too many requests. Please wait a little and try again.'
      )))
    }

    next()
  } catch (error) {
    next(error)
  }
}

const app = createApp(loadServerConfig({
  NODE_ENV: 'production',
  CORS_ORIGINS: '*',
  TRUST_PROXY: '1',
  RATE_LIMIT_WINDOW_SECONDS: '60',
  RATE_LIMIT_MAX: '60'
}), {}, cloudflareRateLimitMiddleware)

app.listen(3000)
export default httpServerHandler({ port: 3000 })
