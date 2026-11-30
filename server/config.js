// Reads server settings from environment variables. Nothing secret lives in the code.
// See .env.example for the full list.

const toInt = (value, fallback, min) => {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n >= min ? n : fallback
}

export function loadServerConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development'

  // CORS_ORIGINS="*"  -> any website may call the API (default; the API is public and read-only)
  // CORS_ORIGINS="https://a.com,https://b.com" -> only those websites
  const corsRaw = (env.CORS_ORIGINS ?? '*').trim() || '*'
  const corsOrigins = corsRaw === '*' ? '*' : corsRaw.split(',').map(s => s.trim()).filter(Boolean)

  // How many reverse proxies sit in front of the app. Hosting platforms (Render, Railway...)
  // put one in front, and the rate limiter needs to know so it sees the real visitor IP.
  const trustProxy = env.TRUST_PROXY === undefined || env.TRUST_PROXY === ''
    ? (nodeEnv === 'production' ? 1 : false)
    : toInt(env.TRUST_PROXY, false, 1)

  return {
    nodeEnv,
    port: toInt(env.PORT, 3000, 0),          // hosting platforms inject PORT
    host: env.HOST || '0.0.0.0',             // 0.0.0.0 = reachable from outside the machine/container
    corsOrigins,
    trustProxy,
    rateLimit: {
      windowMs: toInt(env.RATE_LIMIT_WINDOW_SECONDS, 60, 1) * 1000,
      max: toInt(env.RATE_LIMIT_MAX, 60, 1)  // requests per window, per IP
    }
  }
}
