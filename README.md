# Chennai Metro – Fare & Journey Calculator (CLI + REST API)

Give it a **start** and a **destination** Chennai Metro (CMRL) station and it returns the **travel time** and the **fare** (token, Smart Card and QR).

It can be used in two ways, both powered by the **same calculation engine**:

| | How | For |
|---|---|---|
| **Terminal tool (CLI)** | `node metro.js Guindy Airport` | you, on your computer |
| **HTTP REST API** | `GET /api/v1/journey?from=Guindy&to=Airport` | mobile apps and websites |

> **What changed in version 1.1:** the API was added **on top of** the existing project. The calculation code (`src/`), the data (`data/metro.json`) and the CLI are untouched.
> One small behaviour change: `npm start` now starts the **API server** (hosting platforms run `npm start`). The terminal tool is still `node metro.js …`, or `npm run cli`.

---

## Contents

1. [Architecture](#1-architecture)
2. [Install](#2-install-windows-11--powershell)
3. [Use the terminal tool (CLI)](#3-use-the-terminal-tool-cli)
4. [Start the HTTP API](#4-start-the-http-api)
5. [API reference](#5-api-reference)
6. [Error responses](#6-error-responses)
7. [Configuration (environment variables)](#7-configuration-environment-variables)
8. [Use the API from a mobile app or website](#8-use-the-api-from-a-mobile-app-or-website)
9. [Deploy to the public internet](#9-deploy-to-the-public-internet)
10. [How the numbers are calculated](#10-how-the-numbers-are-calculated)
11. [Tests](#11-tests)
12. [Project layout](#12-project-layout)
13. [Known limitations](#13-known-limitations)

---

## 1. Architecture

```
  Mobile app / website / curl                      Terminal
            |  HTTP                                   |
            v                                         v
  +-----------------------+                    +-------------+
  | server.js  (start)    |                    | metro.js    |
  | server/app.js         |                    | src/cli.js  |
  |   CORS, rate limit    |                    +------+------+
  |   404 / error handler |                           |
  | server/routes/metro.js|  validates the query      |
  +----------+------------+                           |
             |            both call the SAME functions |
             v                                        v
        +--------------------------------------------------+
        | src/index.js   getJourney() / listStations()     |
        |   src/resolver.js  (station name matching)       |
        |   src/planner.js   (route, time, fare)           |
        |   src/data.js --> data/metro.json (no database)  |
        +--------------------------------------------------+
```

* The **API layer** (`server/`) only checks the request, calls the engine and wraps the answer in JSON. It contains **no fare or time logic**, so the CLI and the API can never disagree. A test proves it: the API response must equal `getJourney()` exactly.
* There is **no database**. Everything is in `data/metro.json` (52 stations, fare table, train frequencies) and is loaded into memory at start-up.

---

## 2. Install (Windows 11 / PowerShell)

You need **Node.js 18 or newer** (22 LTS recommended - that is what this was tested on).

```powershell
node --version        # must print v18.x or higher; if not, install the LTS from https://nodejs.org
cd chennai-metro-cli  # the unzipped project folder
npm install           # installs the 3 libraries the API needs: express, cors, express-rate-limit
```

The terminal tool itself needs no libraries; `npm install` is only for the API.

> **If PowerShell says "running scripts is disabled on this system"** (an error mentioning `npm.ps1`), run once:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` - or type `npm.cmd install` / `npm.cmd start` instead of `npm`.

---

## 3. Use the terminal tool (CLI)

Unchanged from before:

```powershell
node metro.js                                   # interactive: asks "From :" and "To :"
node metro.js "Guindy" "Airport"                # one answer
node metro.js Guindy to Koyambedu --details     # quotes optional with the word "to"
node metro.js Egmore Vadapalani --depart 18:30 --day weekday
node metro.js Guindy Airport --json
node metro.js --list                            # all stations
node metro.js --help
```

```
Koyambedu  ->  Chennai International Airport

time  : 34 mins (estimated)
fare  : Rs 40  (Smart Card / QR: Rs 32)
route : Green Line  ->  Blue Line   (change at Arignar Anna Alandur)
```

Shortcut: `npm run cli -- Guindy Airport` (the `--` passes the words on to the tool).

---

## 4. Start the HTTP API

```powershell
npm start
```

You should see:

```
Chennai Metro API running (development)
  local:   http://localhost:3000/health
  journey: http://localhost:3000/api/v1/journey?from=Guindy&to=Airport
  listening on 0.0.0.0:3000
```

Leave that window open - the API runs as long as it is open. Open a **second** PowerShell window to test it. Stop the server with **Ctrl + C**.

| Task | Command |
|---|---|
| Different port | `$env:PORT=4000; npm start` |
| Auto-restart when you edit code | `npm run dev` |
| Use a settings file | `Copy-Item .env.example .env`, then edit `.env` (needs Node 20.12+; otherwise use `$env:NAME=value`) |

If you see `Port 3000 is already in use`, pick another port as shown above.

### Quick test of every endpoint (PowerShell)

In PowerShell, `curl` is an alias for a different command - **always type `curl.exe`**.

```powershell
# 1. Is the server alive?
curl.exe http://localhost:3000/health

# 2. All stations
curl.exe http://localhost:3000/api/v1/stations

# 3. A journey (spaces in names are written %20 inside a URL)
curl.exe "http://localhost:3000/api/v1/journey?from=Guindy&to=Airport"
curl.exe "http://localhost:3000/api/v1/journey?from=Wimco%20Nagar%20Depot&to=Airport&depart=09:00&day=weekday"

# Same thing, but let curl do the encoding for you (easier with spaces)
curl.exe -G "http://localhost:3000/api/v1/journey" --data-urlencode "from=Wimco Nagar Depot" --data-urlencode "to=Airport"

# 4. Also show the HTTP status code (-i), for example for an error
curl.exe -i "http://localhost:3000/api/v1/journey?from=Marina%20Beach&to=Guindy"

# 5. Pretty-printed output using PowerShell itself
Invoke-RestMethod "http://localhost:3000/api/v1/journey?from=Guindy&to=Airport" | ConvertTo-Json -Depth 8
```

Always put the whole URL in double quotes, because `&` has a special meaning in PowerShell.
You can also paste a URL such as `http://localhost:3000/api/v1/journey?from=Guindy&to=Airport` into a browser.

---

## 5. API reference

Base URL: `http://localhost:3000` locally, or your public URL once deployed (section 9).
All responses are JSON. All endpoints use **GET**.

Every response has the same outer shape:

```jsonc
{ "ok": true,  "data": ... }                                  // success
{ "ok": false, "error": { "code": "...", "message": "..." } } // failure
```

### `GET /health`

Checks the server is running. Not rate limited (hosting platforms use it for monitoring).

```json
{
  "ok": true,
  "status": "ok",
  "service": "chennai-metro-cli",
  "version": "1.1.0",
  "uptime_seconds": 2,
  "time": "2026-11-30T06:40:03.211Z"
}
```

### `GET /api/v1/stations`

All 52 stations, from `listStations()`. `data` is a list; `meta.count` is its length.

```json
{
  "ok": true,
  "data": [
    { "code": "B00", "name": "Wimco Nagar Depot", "lines": ["Blue Line"], "interchange": false },
    "... (50 more) ...",
    { "code": "B12", "name": "MGR Central", "lines": ["Blue Line", "Green Line"], "interchange": true }
  ],
  "meta": { "count": 52 }
}
```

(The real response contains all 52.) The three interchange stations are **MGR Central**, **Arignar Anna Alandur** and **Vadapalani**.

### `GET /api/v1/journey`

Time and fare between two stations, from `getJourney()`.

| Query parameter | Required | Description |
|---|---|---|
| `from` | yes | Start station: name, alias (`airport`, `central`, `alandur`), station code (`B21`), partial name, or a small typo (`gundy`) |
| `to` | yes | Destination, same rules |
| `depart` | no | Departure time, 24-hour **IST** `HH:MM`, e.g. `09:00`. Default: now |
| `day` | no | `weekday`, `saturday` or `sunday` (also `mon`...`fri`, `sat`, `sun`). Default: today |

Example: `GET /api/v1/journey?from=Guindy&to=Airport&depart=09:00&day=weekday`

```json
{
  "ok": true,
  "data": {
    "from": { "query": "Guindy", "station": "Guindy", "code": "B21", "matched": "exact" },
    "to": { "query": "Airport", "station": "Chennai International Airport", "code": "B25", "matched": "exact" },
    "time_min": 13,
    "wait_min": 7,
    "total_with_wait_min": 19,
    "headway_min": 7,
    "service_running": true,
    "fare": { "currency": "INR", "token": 30, "smart_card": 24, "qr": 24, "discount_pct": 20 },
    "stops": 4,
    "distance_km": 6.4,
    "legs": [
      {
        "line": "blue",
        "line_name": "Blue Line",
        "from": "Guindy",
        "to": "Chennai International Airport",
        "stops": 4,
        "distance_km": 6.4,
        "ride_min": 13,
        "stations": ["Guindy", "Arignar Anna Alandur", "OTA-Nanganallur Road", "Meenambakkam", "Chennai International Airport"]
      }
    ],
    "interchanges": [],
    "depart": { "day_type": "weekday", "time": "09:00", "assumed_now": false },
    "service_hours": "05:00-23:00",
    "estimated": true,
    "fare_table_updated": "2026-10-09"
  }
}
```

The `data` object is exactly what `getJourney()` returns - nothing is added or changed.

| Field | Meaning |
|---|---|
| `from`, `to` | `query` = what you sent, `station` = official name, `code`, `matched` = `exact` / `partial` / `fuzzy` (typo corrected) |
| `time_min` | **Journey duration in minutes on the metro**: riding + changing trains. Does *not* include waiting for the first train |
| `wait_min` | Walk to platform + average wait for the first train |
| `total_with_wait_min` | `time_min` + `wait_min` |
| `headway_min` | Minutes between trains at the departure time |
| `service_running` | `false` if the metro is not running at that time (figures then assume normal service) |
| `fare.token` / `smart_card` / `qr` | Fares in rupees (`currency: "INR"`). Smart Card and QR are `discount_pct` % cheaper |
| `stops`, `distance_km` | Number of station-to-station hops and the distance |
| `legs` | One entry per metro line used, with its stations in order |
| `interchanges` | Where you change trains: `station`, `from_line`, `to_line`, `transfer_min` (empty if none) |
| `depart` | The day-type and time that were used (`assumed_now: true` if you did not send `depart`) |
| `estimated` | Always `true` - time is a model, not live train data |
| `fare_table_updated` | Date of the fare table in `data/metro.json` |

A trip with a line change (`from=Koyambedu&to=Airport`) has two `legs` and one entry in `interchanges`:

```json
"interchanges": [
  { "station": "Arignar Anna Alandur", "from_line": "Green Line", "to_line": "Blue Line", "transfer_min": 7 }
]
```

### `GET /`

A small JSON description of the API (handy for checking a freshly deployed URL).

---

## 6. Error responses

Every error looks like this - **never** with a stack trace or file paths:

```json
{
  "ok": false,
  "error": {
    "code": "STATION_AMBIGUOUS",
    "message": "\"Anna Nagar\" matches more than one station: Anna Nagar East, Anna Nagar Tower",
    "details": { "which": "from", "input": "Anna Nagar", "candidates": ["Anna Nagar East", "Anna Nagar Tower"] }
  }
}
```

`details` is only present when there is extra information. Use `error.code` (not the message text) in your app's logic.

| HTTP | `error.code` | When | `details` |
|---|---|---|---|
| 400 | `MISSING_PARAMETER` | `from` or `to` is missing or empty | `parameter` |
| 400 | `INVALID_PARAMETER` | a value is repeated, empty (`depart=`), or longer than 100 characters | `parameter` |
| 400 | `STATION_AMBIGUOUS` | the name matches several stations | `which`, `input`, `candidates` |
| 400 | `SAME_STATION` | `from` and `to` are the same station | - |
| 400 | `BAD_TIME` | `depart` is not 24-hour `HH:MM` | - |
| 400 | `BAD_DAY` | `day` is not weekday / saturday / sunday | - |
| 404 | `STATION_NOT_FOUND` | no station matches | `which`, `input`, `suggestions` |
| 404 | `ROUTE_NOT_FOUND` | no such URL | - |
| 405 | `METHOD_NOT_ALLOWED` | e.g. `POST` instead of `GET` (see the `Allow` header) | - |
| 429 | `RATE_LIMITED` | too many requests (see the `Retry-After` header) | - |
| 500 | `INTERNAL_ERROR` | unexpected server problem (details only go to the server log) | - |

Examples (add `-i` to `curl.exe` to see the status code):

```text
GET /api/v1/journey?from=Guindy                     -> 400 MISSING_PARAMETER   Missing required query parameter "to".
GET /api/v1/journey?from=Guindy&to=Guindy           -> 400 SAME_STATION        Start and destination are the same station (Guindy).
GET /api/v1/journey?from=Guindy&to=Airport&depart=25:99
                                                    -> 400 BAD_TIME            Bad time "25:99". Use 24-hour HH:MM, for example 08:30.
GET /api/v1/journey?from=Marina%20Beach&to=Guindy   -> 404 STATION_NOT_FOUND   No metro station found for "Marina Beach".
GET /nope                                           -> 404 ROUTE_NOT_FOUND     No such endpoint: GET /nope
```

---

## 7. Configuration (environment variables)

All optional. See `.env.example`. **The API needs no passwords or API keys, and none are stored in the code.**

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port to listen on. Hosting platforms set this for you |
| `HOST` | `0.0.0.0` | `0.0.0.0` = reachable from outside; `127.0.0.1` = this computer only |
| `NODE_ENV` | `development` | Set to `production` on a host |
| `CORS_ORIGINS` | `*` | Websites allowed to call the API from a browser: `*` for any, or `https://a.com,https://b.com` |
| `RATE_LIMIT_MAX` | `60` | Requests allowed per window, per IP address |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Window length |
| `TRUST_PROXY` | `1` in production, otherwise off | Number of reverse proxies in front of the app (hosting platforms have one). Needed so the rate limiter sees each visitor's real IP |

Setting them in PowerShell for one run: `$env:RATE_LIMIT_MAX=10; $env:CORS_ORIGINS="https://myapp.com"; npm start`

* **CORS** only affects *websites* running in a browser. Native Android/iOS apps ignore it.
* **Rate limiting** is kept in memory per server instance and resets when the server restarts. The remaining allowance is sent in the `RateLimit` response header.

---

## 8. Use the API from a mobile app or website

The same `fetch()` code works in a website, React Native, Expo and Node 18+. Always check `json.ok`:

```js
const API_BASE_URL = 'https://YOUR-APP-NAME.onrender.com'   // your public URL (section 9)

async function getJourney(from, to, { depart, day } = {}) {
  const params = new URLSearchParams({ from, to })          // encodes spaces and symbols for you
  if (depart) params.set('depart', depart)
  if (day) params.set('day', day)

  const res = await fetch(`${API_BASE_URL}/api/v1/journey?${params}`)
  const json = await res.json()

  if (!json.ok) {                                           // error: use json.error.code
    const err = new Error(json.error.message)
    err.code = json.error.code                              // e.g. "STATION_NOT_FOUND"
    err.details = json.error.details                        // e.g. { candidates: [...] }
    throw err
  }
  return json.data
}

// usage
const j = await getJourney('Guindy', 'Airport')
console.log(`${j.time_min} min, Rs ${j.fare.token} (Smart Card Rs ${j.fare.smart_card})`)
```

For a station picker, call `GET /api/v1/stations` once when the app starts and cache the list.

### Complete examples in this project

* `examples/client.mjs` - the code above as a runnable script: `node examples/client.mjs Guindy Airport 09:00` (set `$env:METRO_API_URL="https://..."` to use a deployed server).
* `examples/mobile/MetroFareScreen.js` - a React Native / Expo screen with two text boxes, a button, a loading state, a result card, and tap-to-choose when a station name is ambiguous. *(Written for you to copy into your app; it has not been run on a phone.)*

### Where should the app point?

| Where your app runs | Base URL to use |
|---|---|
| **Deployed API (use this for real apps)** | `https://YOUR-APP-NAME.onrender.com` |
| Android emulator, API on your PC | `http://10.0.2.2:3000` (not `localhost` - that is the emulator itself) |
| iOS simulator, API on your computer | `http://localhost:3000` |
| Real phone on the same Wi-Fi, for testing | `http://<your-PC-IP>:3000`. Find the IP with `ipconfig` (*IPv4 Address*) and allow Node.js through Windows Firewall on **private** networks when asked |

**Use `https://` in a released app.** iOS blocks plain `http://` by default, and so does Android 9 and newer. Hosting platforms such as Render provide HTTPS automatically.

---

## 9. Deploy to the public internet

### Local vs public - what is the difference?

* **`npm start` on your laptop = local.** The API lives only on your computer. `http://localhost:3000` means "this computer"; nobody else can use it, and a phone can't reach it (a phone's `localhost` is the phone itself).
* With the default `HOST=0.0.0.0`, devices **on your home Wi-Fi** can reach `http://<your-PC-IP>:3000`, but only while your laptop is on and the server is running. People elsewhere on the internet still cannot.
* **Public = running on a computer that is on the internet 24/7 and has a public address.** You do not open your home router to the world (don't). Instead you *rent* a small server from a hosting company, upload the project, and the company gives you a public `https://...` URL.

### Option A (recommended, free): Render

1. **Put the project on GitHub.** Create an empty repository on github.com (for example `chennai-metro-api`), then in PowerShell inside the project folder:
   ```powershell
   git init
   git add .
   git commit -m "Chennai Metro API"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/chennai-metro-api.git
   git push -u origin main
   ```
   (`.gitignore` already keeps `node_modules` and your `.env` out. Keep `package-lock.json` - the build uses it.)
2. Sign up at **render.com**. The free web-service plan is advertised as needing no credit card - confirm that when you sign up.
3. Create the service, either way:
   * **Blueprint (easiest):** *New -> Blueprint ->* choose your repo. Render reads `render.yaml` and fills everything in.
   * **By hand:** *New -> Web Service ->* choose your repo, then set: Language **Node**, Build Command `npm ci`, Start Command `npm start`, Instance Type **Free**, Health Check Path `/health`, and the environment variable `NODE_ENV` = `production`.
4. Wait until the deploy log says the service is live (a few minutes).
5. **Your public URL** is shown at the top of the service page, in the form `https://<service-name>.onrender.com`.
6. Test it (PowerShell):
   ```powershell
   curl.exe https://<service-name>.onrender.com/health
   curl.exe "https://<service-name>.onrender.com/api/v1/journey?from=Guindy&to=Airport"
   ```
7. Put that URL into your mobile app as `API_BASE_URL`. Every `git push` to `main` redeploys automatically.

You do **not** set `PORT` yourself - Render provides it, and `server.js` reads `process.env.PORT` and listens on `0.0.0.0`, which is what hosting platforms require.

### Free-tier limitations (Render, per its documentation in November 2026)

* **Sleeps when idle:** a free web service spins down after **15 minutes without traffic**; the next request then takes **about a minute** while it wakes up. Your app should show a loading state and use a generous timeout (the examples use 70 seconds).
* **750 free instance hours per month**; if you use them all, free services are suspended until next month.
* Render may restart a free service at any time. (This API stores no files or data, so that is harmless.)
* Limited CPU and memory - fine for this small API, not for heavy traffic.
* Optional workaround for the sleep: a free uptime pinger (for example cron-job.org) calling `/health` every ~10 minutes keeps it awake, but it uses up your monthly hours (one always-on service is ~720 h, inside the 750). A paid plan removes sleeping altogether.
* Terms change - check **render.com/docs/free** before relying on it.

### Other platforms

Any host that runs Node.js and provides a `PORT` works (build `npm ci`, start `npm start`, health check `/health`), for example Railway or Fly.io. I did not verify their current free terms; one comparison article says Railway's free credit is only about $1 per month, and some platforms ask for a card at sign-up. Check each pricing page. Nothing in this project is tied to Render.

### Before you share the URL publicly

* Set `CORS_ORIGINS` to your website's address if only your own site should call it from browsers.
* The API is open to everyone (no API key). The built-in limit is 60 requests/minute per IP. If it is abused, lower `RATE_LIMIT_MAX` or add an API key later.
* After changing `data/metro.json` (new fares or stations), `git push` again to redeploy.

---

## 10. How the numbers are calculated

**Fare** - looked up in CMRL's station-to-station fare table (52 x 52 stations, dated 2026-10-09): token Rs 10 / 20 / 30 / 40 / 50. Smart Card and QR are 20 % cheaper (Rs 8 / 16 / 24 / 32 / 40). A journey with a line change is one ticket.

**Time** - an estimate (CMRL publishes no live train data):

```
time_min    = riding time + interchange time
riding      = distance / 35 km/h  +  0.4 min per station stop
interchange = 3 min walk + half the gap between trains
```

`wait_min` = 3 min to the platform + half the gap between trains at the departure time. The gap between trains comes from CMRL's published frequency bands (different for weekday / Saturday / Sunday). The constants are in `src/config.js`. Routes are chosen by shortest **distance** over the Blue, Green and Yellow (Phase 2) lines.

---

## 11. Tests

```powershell
npm test            # everything: CLI tests + API tests
npm run test:cli    # only the original terminal / engine tests
npm run test:api    # only the HTTP API tests
```

* `test/metro.test.js` - the original tests (fares, routing, time formula, station matching, the CLI itself).
* `test/api.test.js` - starts the real server on a random port and sends real HTTP requests: health, stations, a successful journey (and that it equals `getJourney()` exactly), invalid / ambiguous station, missing / invalid parameters, bad time and day, same station, unknown routes, wrong method, CORS (open and restricted), rate limiting, configuration parsing, that internal errors never leak details, and the real `server.js` process (starts on the platform's `PORT`, friendly message when the port is taken, clean shutdown on SIGTERM).

---

## 12. Project layout

```
chennai-metro-cli/
|-- metro.js                 CLI entry point            (node metro.js ...)
|-- server.js                API entry point            (npm start)           NEW
|-- package.json
|-- package-lock.json        exact library versions (used by "npm ci")         NEW
|-- .env.example             list of settings, no secrets                      NEW
|-- .gitignore                                                                 NEW
|-- render.yaml              one-click Render deployment                       NEW
|-- data/
|   `-- metro.json           stations, lines, fares, aliases, train frequencies
|-- src/                     calculation engine + CLI  (unchanged)
|   |-- index.js             getJourney(), listStations(), MetroError
|   |-- planner.js           route, time, fare
|   |-- resolver.js          station-name matching
|   `-- data.js, config.js, cli.js
|-- server/                  HTTP API layer                                    NEW
|   |-- app.js               Express app: CORS, rate limit, 404, error handler
|   |-- config.js            reads environment variables
|   |-- errors.js            error codes -> HTTP status, JSON error format
|   `-- routes/metro.js      /api/v1/stations and /api/v1/journey
|-- examples/                                                                  NEW
|   |-- client.mjs           runnable fetch() client
|   `-- mobile/MetroFareScreen.js    React Native / Expo example
|-- test/
|   |-- metro.test.js        original tests (unchanged)
|   `-- api.test.js          API tests                                         NEW
`-- tools/extract_metro_data.mjs     how data/metro.json was built (unchanged)
```

---

## 13. Known limitations

* **Time is an estimate**, not live train tracking; real trips differ by a few minutes.
* **Metro stations only.** Places such as "Marina Beach" or "T Nagar" are not stations and give `STATION_NOT_FOUND`. No bus routes, and no walking time to or from stations.
* **Data is static**: stations, fares and train frequencies come from `data/metro.json` (fare table dated 2026-10-09, taken from the original project's files). Updating it means editing the file (see `tools/extract_metro_data.mjs`) and redeploying. The 2026 Phase 2 data could not be independently verified here.
* **No API keys or accounts**: the API is open; the only protection is the per-IP rate limit, which is kept in memory per server instance and resets on restart.
* **Free hosting sleeps** (about a minute to wake) - see section 9.
* Tested on Node.js 22 (Linux). The commands in this README use Windows PowerShell syntax, but they have not been run on Windows 11 itself; the code avoids OS-specific paths.

## Deploy to Cloudflare Workers

This repository includes a Cloudflare Workers entry point (`worker.js`) and Wrangler
configuration (`wrangler.jsonc`). The regular Node.js server (`server.js`) remains
available for local development. On Workers, API requests use Cloudflare's native Rate
Limiting binding (60 requests per IP per 60-second period, approximate per location);
the regular Node.js server continues to use `express-rate-limit`.

From the project folder, use:

```powershell
npx wrangler dev
```

Test the local Worker URL shown by Wrangler, then deploy with:

```powershell
npx wrangler deploy
```

Wrangler will print the public `workers.dev` URL after deployment. No custom domain
or paid API key is required for this setup. Cloudflare Workers Free plan limits apply.
