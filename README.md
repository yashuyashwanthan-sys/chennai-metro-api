# Chennai Metro API

A Chennai Metro (CMRL) journey time and fare calculator, available as a **command-line application** and a **public REST API** with interactive Swagger documentation.

The API is deployed using Cloudflare Workers, so developers can access it through a public HTTPS URL without running the project on their own computers.

## Live API

| Resource | URL |
|---|---|
| API Base URL | https://chennai-metro-api.yashuyashwanthan4.workers.dev |
| Swagger UI | https://chennai-metro-api.yashuyashwanthan4.workers.dev/docs |
| OpenAPI Specification (JSON) | https://chennai-metro-api.yashuyashwanthan4.workers.dev/openapi.json |
| Health Check | https://chennai-metro-api.yashuyashwanthan4.workers.dev/health |

**Try the API:** [Open Swagger UI](https://chennai-metro-api.yashuyashwanthan4.workers.dev/docs)

Swagger UI lets you explore the available endpoints, enter parameters, send requests, and inspect JSON responses directly in your browser.

---

## 1. Project overview

The Chennai Metro API calculates an estimated journey between two Chennai Metro stations.

It provides information such as:

- Source and destination station details.
- Metro line and route information.
- Estimated journey duration.
- Estimated waiting time.
- Distance and number of stops.
- Token, Smart Card, and QR fares.
- Interchange information when changing metro lines.

The project has two main ways to use the same journey calculation engine:

| Application | Purpose |
|---|---|
| Command-line interface (CLI) | Use the calculator directly from a terminal |
| REST API | Allow websites, mobile applications, and other programs to request journey information over HTTP |

The API uses the existing journey calculation engine. The HTTP layer validates incoming requests and returns the results in JSON format.

## 2. Technologies used

| Technology | Purpose |
|---|---|
| JavaScript (ES Modules) | Main programming language |
| Node.js | Local runtime |
| Express.js | HTTP API server |
| REST API | Communication through HTTP requests |
| JSON | API responses and metro data |
| Swagger UI | Interactive API documentation |
| OpenAPI 3.0.3 | API specification |
| Cloudflare Workers | Public API deployment |
| Wrangler | Cloudflare deployment tool |
| Node.js Test Runner | Automated testing |

## 3. Project architecture

The project is organized into three main layers.

### A. Metro calculation engine

The calculation engine contains the core journey-planning logic.

Important files:

- `src/index.js` – Exposes the main functions, including `getJourney()` and `listStations()`.
- `src/planner.js` – Handles route planning, journey time, and fare calculations.
- `src/resolver.js` – Matches user-entered station names with known stations.
- `src/data.js` – Provides access to the metro data.
- `src/config.js` – Contains calculation configuration.
- `src/cli.js` – Handles command-line interaction.

### B. HTTP API layer

The API layer allows external applications to communicate with the calculation engine.

Important files:

- `server/app.js` – Creates the Express application and configures middleware, routes, and error handling.
- `server/config.js` – Reads local server configuration.
- `server/errors.js` – Handles API errors and JSON error responses.
- `server/routes/metro.js` – Defines the station and journey API endpoints.
- `server.js` – Starts the local Node.js API server.

The API layer does not duplicate the journey calculation logic. It validates the request, calls the existing calculation engine, and returns its result as JSON.

### C. Cloudflare deployment layer

The Cloudflare deployment allows the API to run publicly.

Important files:

- `worker.js` – Cloudflare Workers entry point.
- `wrangler.jsonc` – Cloudflare Workers configuration.
- `openapi.yaml` – OpenAPI specification file.
- `server/app.js` – Shared API application used by the local server and Worker.

The local Node.js server uses `server.js`, while the Cloudflare deployment uses `worker.js`.

---

## 4. Getting started locally

### Requirements

Install the following:

- Node.js 18 or newer
- npm
- Git (optional, for cloning the repository)

Check your installed versions:

```powershell
node --version
npm --version
```

### Clone the repository

```powershell
git clone https://github.com/yashuyashwanthan-sys/chennai-metro-api.git
```

Move into the project folder:

```powershell
cd chennai-metro-api
```

### Install dependencies

```powershell
npm ci
```

This installs the dependencies listed in `package-lock.json`.

### Run the API locally

```powershell
npm start
```

The local API runs on:

```text
http://localhost:3000
```

Open the health endpoint:

```text
http://localhost:3000/health
```

Try a journey:

```text
http://localhost:3000/api/v1/journey?from=Guindy&to=Airport
```

### Run in development mode

```powershell
npm run dev
```

This starts the local server with Node.js watch mode.

### Run the command-line application

```powershell
npm run cli
```

This starts the original terminal-based metro calculator.

---

## 5. Public REST API endpoints

The deployed API provides the following endpoints.

| HTTP Method | Endpoint | Description |
|---|---|---|
| GET | `/` | Basic service information and endpoint list |
| GET | `/health` | Checks API health |
| GET | `/api/v1/stations` | Returns the available metro stations |
| GET | `/api/v1/journey` | Calculates a journey between two stations |
| GET | `/openapi.json` | Returns the OpenAPI specification |
| GET | `/docs` | Opens the Swagger UI documentation |

### 5.1 Health check

Request:

```http
GET /health
```

Full URL:

```text
https://chennai-metro-api.yashuyashwanthan4.workers.dev/health
```

This endpoint checks whether the API is responding.

### 5.2 Get all stations

Request:

```http
GET /api/v1/stations
```

Full URL:

```text
https://chennai-metro-api.yashuyashwanthan4.workers.dev/api/v1/stations
```

This endpoint returns the available station information.

The current project data contains 52 metro stations.

### 5.3 Calculate a journey

Request:

```http
GET /api/v1/journey?from=Guindy&to=Airport
```

Full URL:

```text
https://chennai-metro-api.yashuyashwanthan4.workers.dev/api/v1/journey?from=Guindy&to=Airport
```

The endpoint accepts the following query parameters:

| Parameter | Required | Description |
|---|---|---|
| `from` | Yes | Starting metro station |
| `to` | Yes | Destination metro station |
| `depart` | No | Departure time in `HH:MM` format |
| `day` | No | Day type: `weekday`, `saturday`, or `sunday` |

Example with departure time and day:

```text
https://chennai-metro-api.yashuyashwanthan4.workers.dev/api/v1/journey?from=Guindy&to=Airport&depart=09:00&day=weekday
```

Station names containing spaces are automatically URL-encoded by tools such as `URLSearchParams`.

---

## 6. Example API response

Example request:

```text
GET /api/v1/journey?from=Guindy&to=Airport&depart=09:00
```

Example successful response:

```json
{
  "ok": true,
  "data": {
    "from": {
      "query": "Guindy",
      "station": "Guindy",
      "code": "B21",
      "matched": "exact"
    },
    "to": {
      "query": "Airport",
      "station": "Chennai International Airport",
      "code": "B25",
      "matched": "exact"
    },
    "time_min": 13,
    "wait_min": 7,
    "total_with_wait_min": 19,
    "headway_min": 7,
    "service_running": true,
    "fare": {
      "currency": "INR",
      "token": 30,
      "smart_card": 24,
      "qr": 24,
      "discount_pct": 20
    },
    "stops": 4,
    "distance_km": 6.4,
    "estimated": true,
    "fare_table_updated": "2026-10-09"
  }
}
```

This is a shortened example of the response. The actual response also contains route legs, station sequences, interchange information, and departure details.

### Understanding the response

| Field | Meaning |
|---|---|
| `from` | Starting station and matching information |
| `to` | Destination station and matching information |
| `time_min` | Estimated time travelling on the metro |
| `wait_min` | Estimated initial waiting time |
| `total_with_wait_min` | Journey time plus initial waiting time |
| `headway_min` | Estimated gap between trains |
| `service_running` | Whether the service is expected to be running |
| `fare.token` | Token fare in INR |
| `fare.smart_card` | Smart Card fare in INR |
| `fare.qr` | QR fare in INR |
| `stops` | Number of station-to-station hops |
| `distance_km` | Estimated route distance |
| `legs` | Details of the metro lines used |
| `interchanges` | Information about changing lines |
| `estimated` | Indicates that journey timing is estimated |
| `fare_table_updated` | Date of the fare data used |

The `data` object contains the journey result returned by the existing calculation engine.

---

## 7. Swagger UI documentation

Swagger UI provides an interactive browser-based interface for exploring and testing the API.

**Live documentation:**

https://chennai-metro-api.yashuyashwanthan4.workers.dev/docs

**OpenAPI JSON:**

https://chennai-metro-api.yashuyashwanthan4.workers.dev/openapi.json

### How to test an endpoint using Swagger UI

1. Open the Swagger UI URL.
2. Select an endpoint, such as `GET /api/v1/journey`.
3. Expand the endpoint.
4. Select **Try it out**.
5. Enter the required parameters:
   - `from`: Guindy
   - `to`: Airport
   - `depart`: 09:00 (optional)
   - `day`: weekday (optional)
6. Select **Execute**.
7. Inspect the generated request URL and JSON response.

Swagger UI is a documentation interface. It sends HTTP requests to the deployed API; it does not perform the journey calculation itself.

---

## 8. Using the API in a website or mobile application

Any application that can send HTTP requests can use this API.

Examples include:

- JavaScript websites
- React applications
- React Native applications
- Expo applications
- Node.js applications
- Python applications

### JavaScript example

```javascript
const API_BASE_URL =
  'https://chennai-metro-api.yashuyashwanthan4.workers.dev';

async function getJourney(from, to, { depart, day } = {}) {
  const params = new URLSearchParams({ from, to });

  if (depart) params.set('depart', depart);
  if (day) params.set('day', day);

  const response = await fetch(
    `${API_BASE_URL}/api/v1/journey?${params}`
  );

  const json = await response.json();

  if (!response.ok || !json.ok) {
    throw new Error(
      json.error?.message || 'Unable to retrieve journey'
    );
  }

  return json.data;
}

// Example usage
const journey = await getJourney('Guindy', 'Airport', {
  depart: '09:00',
  day: 'weekday'
});

console.log(journey);
```

### Runnable client example

The repository also includes:

```text
examples/client.mjs
```

Run it using:

```powershell
node examples/client.mjs Guindy Airport 09:00
```

The example client supports the deployed API through the `METRO_API_URL` environment variable. If it is not set, it uses the local server URL.

For example:

```powershell
$env:METRO_API_URL="https://chennai-metro-api.yashuyashwanthan4.workers.dev"
node examples/client.mjs Guindy Airport 09:00
```

### React Native / Expo example

The repository includes:

```text
examples/mobile/MetroFareScreen.js
```

This example demonstrates a mobile screen with station inputs, a journey search button, loading state, and journey result display.

It is provided as an example to integrate into a React Native or Expo application; it has not been verified as a complete standalone mobile application.

---

## 9. Public deployment using Cloudflare Workers

The API is deployed using **Cloudflare Workers**.

### Why Cloudflare Workers?

In local development, the API runs on the developer's computer. Other people cannot access that local server over the public internet.

Cloudflare Workers runs the deployed application on Cloudflare's infrastructure and provides a public HTTPS address.

This means:

- The API can be accessed from different computers and mobile devices.
- The developer's laptop does not need to remain switched on.
- Other applications can send requests using the public URL.
- The API can be tested through Swagger UI without opening VS Code.

### Cloudflare deployment configuration

The repository includes:

| File | Purpose |
|---|---|
| `worker.js` | Entry point for Cloudflare Workers |
| `wrangler.jsonc` | Worker configuration |
| `server/app.js` | Shared API application |
| `openapi.yaml` | OpenAPI specification |

The Worker is configured with a Cloudflare rate-limiting binding:

```text
METRO_API_LIMITER
```

The configured limit is 60 requests per 60 seconds.

### Deployment steps

Requirements:

- Node.js and npm
- A Cloudflare account
- Wrangler CLI authentication

From the project directory, install dependencies:

```powershell
npm ci
```

Authenticate with Cloudflare:

```powershell
npx wrangler login
```

Deploy the Worker:

```powershell
npx wrangler deploy
```

After deployment, test the public health endpoint and Swagger UI.

**Important:** The Cloudflare rate-limiting binding must exist and match the binding configured in `wrangler.jsonc`.

### Local versus public API

| Local API | Public Cloudflare API |
|---|---|
| Runs on the developer's computer | Runs on Cloudflare Workers |
| Uses `http://localhost:3000` | Uses a public HTTPS URL |
| Requires the local server to be running | Does not require the developer's laptop to stay on |
| Mainly used for development and testing | Can be accessed by external applications |

---

## 10. Configuration and environment variables

The local Node.js server supports environment variables for configuration.

See `.env.example` for the available settings.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Local API server port |
| `HOST` | `0.0.0.0` | Network interface used by the local server |
| `NODE_ENV` | `development` | Runtime environment |
| `CORS_ORIGINS` | `*` | Websites allowed to call the API |
| `RATE_LIMIT_MAX` | `60` | Maximum requests per rate-limit window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Rate-limit window duration |
| `TRUST_PROXY` | Depends on environment | Number of trusted reverse proxies |

These settings configure the local Node.js server. Cloudflare deployment settings are managed through the Worker configuration and Cloudflare bindings.

The API does not require passwords or API keys for its current public read-only endpoints.

### CORS

CORS controls which websites can call the API from a browser.

It does not normally restrict native Android or iOS application requests.

### Rate limiting

The local Express server uses an in-memory rate limiter. Its counters reset when that server instance restarts.

The deployed Cloudflare Worker uses the configured Cloudflare rate-limiting binding.

---

## 11. How journey time and fares are calculated

### Fare calculation

Fares are looked up using the station-to-station fare data stored in:

```text
data/metro.json
```

The project fare table contains 52 × 52 station combinations and is dated **2026-10-09**.

The documented fare levels are:

| Fare type | Fare values |
|---|---|
| Token | ₹10, ₹20, ₹30, ₹40, ₹50 |
| Smart Card | ₹8, ₹16, ₹24, ₹32, ₹40 |
| QR | ₹8, ₹16, ₹24, ₹32, ₹40 |

Smart Card and QR fares are 20% cheaper than the corresponding token fare.

A journey involving a line change is treated as one ticket.

### Journey time calculation

Journey time is an estimate, not live train tracking.

The calculation uses the following model:

```text
time_min = riding time + interchange time

riding =
  distance / 35 km/h
  + 0.4 minutes per station stop

interchange =
  3 minutes walking
  + half the gap between trains
```

The initial waiting time is estimated separately:

```text
wait_min =
  3 minutes to the platform
  + half the gap between trains
```

Train frequency estimates use weekday, Saturday, and Sunday frequency bands.

The calculation constants are maintained in:

```text
src/config.js
```

The route planner selects routes based on shortest distance across the Blue, Green, and Yellow (Phase 2) lines represented in the project data.

---

## 12. Testing

The project uses Node.js's built-in test runner.

Run all tests:

```powershell
npm test
```

Run only the original metro calculation and CLI tests:

```powershell
npm run test:cli
```

Run only the HTTP API tests:

```powershell
npm run test:api
```

The API tests cover:

- Health endpoint
- Station list endpoint
- Successful journey requests
- Journey result consistency with the calculation engine
- Invalid and ambiguous station names
- Missing and invalid query parameters
- Invalid departure time and day
- Same-station journeys
- Unknown routes and unsupported HTTP methods
- CORS behavior
- Rate limiting
- Configuration parsing
- Error handling
- Local server startup and shutdown

**Latest project verification:** All 41 tests passed in the updated project copy and again after copying the files into the original GitHub working tree.

---

## 13. Project structure

```text
chennai-metro-api/
|
|-- data/
|   `-- metro.json
|
|-- examples/
|   |-- client.mjs
|   `-- mobile/
|       `-- MetroFareScreen.js
|
|-- server/
|   |-- app.js
|   |-- config.js
|   |-- errors.js
|   `-- routes/
|       `-- metro.js
|
|-- src/
|   |-- index.js
|   |-- planner.js
|   |-- resolver.js
|   |-- data.js
|   |-- config.js
|   `-- cli.js
|
|-- test/
|   |-- metro.test.js
|   `-- api.test.js
|
|-- tools/
|   `-- extract_metro_data.mjs
|
|-- .env.example
|-- .gitignore
|-- metro.js
|-- openapi.yaml
|-- package.json
|-- package-lock.json
|-- README.md
|-- server.js
|-- worker.js
`-- wrangler.jsonc
```

---

## 14. Known limitations

* **Estimated journey time:** The API does not provide live train GPS tracking or service updates. Journey durations are estimates and actual trips may differ.
* **Metro stations only:** The API does not calculate bus journeys or walking directions to or from stations. Places such as "Marina Beach" or "T Nagar" are not stations and return `STATION_NOT_FOUND`.
* **Static data:** Station, fare, and train-frequency information is stored in `data/metro.json` and is not synchronized automatically with live CMRL systems. The fare table is dated 2026-10-09; updates require changing the project data and redeploying.
* **Phase 2 data:** The Yellow Line is represented in the project data, but its current operational status and timetable have not been independently verified and should not be treated as live information.
* **Public access:** The read-only API does not require API keys or user accounts. Requests are rate-limited; the Cloudflare Worker uses its configured rate-limiting binding, while the local Express server's in-memory counters reset when the server restarts.
* The project was tested on Node.js 22 (Linux). The commands in this README use Windows PowerShell syntax, but have not been run on Windows 11.

## 15. Future improvements

Possible improvements include:

* Integrating verified live metro service information.
* Automating fare and station data updates from verified CMRL sources.
