<p align="center">
  <img src="./frontend/public/logo.png" alt="Watt a Drive app icon" width="80">
</p>
<h1 align="center">Watt a Drive</h1>
<p align="center">EV Trips, Energy &amp; Charging</p>

<p align="center">English | <a href="README.md">简体中文</a></p>

<p align="center">
  <a href="https://github.com/DeaglePC/TeslamateCyberUI/stargazers">
    <img src="https://img.shields.io/github/stars/DeaglePC/TeslamateCyberUI?style=for-the-badge&color=00f0ff&labelColor=222222&logo=github" alt="GitHub Stars" />
  </a>
  <a href="https://tsl.deaglepc.cn/">
    <img src="https://img.shields.io/website?url=https%3A%2F%2Ftsl.deaglepc.cn%2F&style=for-the-badge&color=00f0ff&labelColor=222222&logo=vercel" alt="Website Status" />
  </a>
  <a href="https://hub.docker.com/r/dupengcheng66666/teslamate-cyberui">
    <img src="https://img.shields.io/docker/pulls/dupengcheng66666/teslamate-cyberui?style=for-the-badge&color=00f0ff&labelColor=222222&logo=docker&label=frontend" alt="Frontend Docker Pulls" />
  </a>
  <a href="https://hub.docker.com/r/dupengcheng66666/teslamate-cyberui-backend">
    <img src="https://img.shields.io/docker/pulls/dupengcheng66666/teslamate-cyberui-backend?style=for-the-badge&color=00f0ff&labelColor=222222&logo=docker&label=backend" alt="Backend Docker Pulls" />
  </a>
</p>

<p align="center">Use your TeslaMate data to check vehicle status, review trips and track charging costs on the web, Windows, macOS, Android, iPhone, iPad and Apple Watch.</p>

<p align="center">
  <a href="https://tsl.deaglepc.cn/?backend=https://tsldemo.deaglepc.cn/">Live demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="https://github.com/DeaglePC/TeslamateCyberUI/releases/latest">Download apps</a> ·
  <a href="./native/README.md">Platform setup and builds</a> ·
  <a href="./frontend">Web client</a> ·
  <a href="./native/apple/CyberUI.xcodeproj">Xcode project</a>
</p>

![Watt a Drive desktop overview showing a Model 3 charging, its location, seven days of battery history and recent activity](./screenshots/en/web.webp)

The [demo site](https://tsl.deaglepc.cn/) uses a [sample backend](https://tsldemo.deaglepc.cn). You can explore it without connecting your car. Changes are temporary and charge pricing is read-only.

**Windows installation**

Download the `x64` installer for Intel or AMD PCs, or `arm64` for Windows on Arm, from [GitHub Releases](https://github.com/DeaglePC/TeslamateCyberUI/releases). The installer includes .NET and downloads WebView2 if needed. An `unsigned` filename indicates that the installer lacks a publisher signature. Compare its SHA-256 with `SHA256SUMS` before running it. See the [Windows guide](./native/README.md#windows).

## Features

| View | What you can do |
| --- | --- |
| Overview | Check battery level, remaining range, lock status and last known location. While charging, see power, energy added and either the estimated finish time or elapsed time. |
| Vehicle details | Drag the car to rotate it. Open the details to preview paint, switch cars or check the VIN, software version, odometer and temperatures. |
| Battery & activity | Compare battery readings with periods of driving, charging and parking. Choose 24 hours, 7 days or a custom range and select a point to see the reading. |
| Trips | Filter by date, follow a route, inspect speed, battery changes and average consumption, or save trip details as an image. |
| Charging | Review battery and power curves, record a payment or estimate costs by location. Explore daily totals, a calendar and a map of charging sites. |
| Settings | Manage the server, map provider, language, units and appearance. Check the size of the PostgreSQL database. |

<table align="center">
  <tr>
    <th>Vehicle status</th>
    <th>Trips</th>
    <th>Charging sessions</th>
  </tr>
  <tr>
    <td valign="top"><a href="./screenshots/en/home.webp"><img src="./screenshots/en/home.webp" alt="Vehicle status" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/en/drive-list.webp"><img src="./screenshots/en/drive-list.webp" alt="Trips" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/en/charge-list.webp"><img src="./screenshots/en/charge-list.webp" alt="Charging sessions" width="250" /></a></td>
  </tr>
  <tr>
    <th>Settings</th>
    <th>Trip details</th>
    <th>Charge details</th>
  </tr>
  <tr>
    <td valign="top"><a href="./screenshots/en/setting.webp"><img src="./screenshots/en/setting.webp" alt="Settings" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/en/drive-detail.webp"><img src="./screenshots/en/drive-detail.webp" alt="Trip details" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/en/charge-detail.webp"><img src="./screenshots/en/charge-detail.webp" alt="Charge details" width="250" /></a></td>
  </tr>
</table>

These screenshots show Watt a Drive on desktop and mobile with sample vehicle and trip data. The Model 3 by RBLXSupercars / brandonleong28 is used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) with changes to geometry, lighting and materials. See [asset credits](./frontend/public/vehicle/CREDITS.txt). Maps by [OpenFreeMap](https://openfreemap.org/), [© OpenMapTiles](https://openmaptiles.org/) and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Table of Contents

- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [Feature Details](#feature-details)
- [Refresh and Caching](#refresh-and-caching)
- [Relationship with TeslaMate](#relationship-with-teslamate)
- [Tech Stack](#tech-stack)
- [Development Guide](#development-guide)
- [AI IDE Skill](#ai-ide-skill)
- [FAQ](#faq)

## Quick Start

With TeslaMate running and Docker Compose installed, you can deploy CyberUI on the same host or another machine on your network. To explore the interface without a database, use [local sample data](#local-sample-data).

### Docker deployment

For a new installation, clone the project and copy the example configuration. For an existing checkout, work from the repository root and keep your current `.env`.

```bash
git clone https://github.com/DeaglePC/TeslamateCyberUI.git
cd TeslamateCyberUI
cp .env.example .env
```

Edit `.env` with your TeslaMate PostgreSQL credentials. Set `TESLAMATE_DB_HOST` to a hostname or IP address **reachable from the CyberUI backend container**.

```dotenv
TESLAMATE_DB_HOST=192.168.1.100
TESLAMATE_DB_PORT=5432
TESLAMATE_DB_USER=teslamate
TESLAMATE_DB_PASSWORD=your_password_here
TESLAMATE_DB_NAME=teslamate
```

<details>
<summary>My database is only reachable on the TeslaMate Docker network</summary>

Connect the backend to both networks. Keep `cyberui-internal` so the frontend can reach the backend. Merge these entries into the Compose file you use, replacing `teslamate_default` with your network name.

```yaml
services:
  backend:
    networks:
      - cyberui-internal
      - teslamate_default

networks:
  teslamate_default:
    external: true
```

If the database service is called `database`, set `TESLAMATE_DB_HOST=database` in `.env`. If your MQTT broker is called `mosquitto`, also set `TESLAMATE_MQTT_HOST=mosquitto`. This setup keeps PostgreSQL on the Docker network without publishing its port on the host.

</details>

Choose one deployment method. To install or upgrade the **published release**, pull both images and start the services.

```bash
docker compose pull
docker compose up -d
docker compose ps
```

To **build from source**, check out the branch you want and build both services with the [source build configuration](./docker-compose.build.yml). Docker Hub's `latest` image follows [version tags](./.github/workflows/docker-publish.yml) and can lag behind a development branch.

```bash
docker compose -f docker-compose.build.yml up -d --build
```

### First connection

1. Open [http://localhost:8080](http://localhost:8080) on the deployment host. On another device, use the host's domain name or LAN address.
2. Choose **Use this site** to route `/api/` requests through the bundled Nginx proxy. A standalone client can also use the backend URL directly, such as `http://server:8899`. Omit `/api/v1`.
3. If you set `CYBERUI_API_KEY`, enter the server API key. Choose **Test and connect**. The client saves the connection locally once verification succeeds.

On a phone, `localhost` points to the phone itself. Use HTTPS when connecting from other devices. You can change or remove the connection in **Settings → Server**.

## Configuration

The defaults below apply to the included Compose files. See [docker-compose.yml](./docker-compose.yml) and [docker-compose.build.yml](./docker-compose.build.yml) for complete settings and [.env.example](./.env.example) for common variables.

### Database and services

| Variable | Purpose | Default |
| --- | --- | --- |
| `TESLAMATE_DB_HOST` | PostgreSQL host | Required |
| `TESLAMATE_DB_PORT` | PostgreSQL port | `5432` |
| `TESLAMATE_DB_USER` | Database user | Required |
| `TESLAMATE_DB_PASSWORD` | Database password | Required |
| `TESLAMATE_DB_NAME` | Database name | `teslamate` |
| `TESLAMATE_DB_SSLMODE` | PostgreSQL SSL mode | `disable` |
| `CYBERUI_PORT` | Web port on the host | `8080` |
| `CYBERUI_API_PORT` | Direct API port on the host | `8899` |
| `CYBERUI_API_KEY` | Server API key. Leave empty to disable authentication. | Empty |
| `CYBERUI_SERVER_MODE` | Server mode, `debug` or `release` | `release` |
| `CYBERUI_MOCK_DATA` | Use sample data and skip the database connection | `false` |
| `LOG_LEVEL` | Log level, `debug`, `info`, `warn` or `error` | `info` |
| `TZ` | Container time zone | `Asia/Shanghai` |
| `UMAMI_WEBSITE_ID` | Optional Umami website ID | Empty |
| `UMAMI_SCRIPT_URL` | Umami script URL, used only with a website ID | `https://cloud.umami.is/script.js` |

Both Compose files validate the three required database variables even in mock mode. For a local preview, you can [run the mock backend directly](#local-sample-data).

### Optional MQTT connection

When connected to TeslaMate's MQTT broker, the backend adds the latest lock, plug and Sentry Mode readings to vehicle status. While charging, it also updates the energy added and time remaining. Database records remain available if the broker is unreachable.

| Variable | Purpose | Default |
| --- | --- | --- |
| `TESLAMATE_MQTT_HOST` | MQTT broker host | `TESLAMATE_DB_HOST` |
| `TESLAMATE_MQTT_PORT` | MQTT broker port | `1883` |
| `TESLAMATE_MQTT_USERNAME` | Username | Empty |
| `TESLAMATE_MQTT_PASSWORD` | Password | Empty |
| `TESLAMATE_MQTT_CLIENT_ID` | Client ID prefix | `teslamate-cyberui-backend` |

### Maps and frontend builds

The default map uses OpenStreetMap data and requires no key. Watt a Drive loads OpenFreeMap vector tiles and falls back to standard OpenStreetMap tiles if vector rendering is unavailable. Maps need an internet connection.

For AMap, create a **Web 端 (JS API)** key on the [AMap developer portal](https://console.amap.com/dev/key/app). Enter it under **Settings → Map service → AMap API key** and choose **Verify and enable**. Watt a Drive handles GCJ-02 coordinate conversion. It uses the default map outside mainland China or when AMap is unavailable.

| Variable | Purpose | Default |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Server URL suggested on first connection | Empty |
| `VITE_AMAP_SERVICE_HOST` | Public URL of the AMap JS API proxy | Empty |

Both variables take effect when you build the frontend. For Docker, rebuild with `docker-compose.build.yml`. Keep the AMap security secret on the proxy server. The Web JS API key and map preference sync across devices connected to the same backend.

Use `?backend=` to supply and test a server address, as in the [demo connection link](https://tsl.deaglepc.cn/?backend=https://tsldemo.deaglepc.cn/). The client also recognizes `apikey`. Enter real keys on the connection screen and share only the server address.

## Feature Details

### Vehicle overview and maps

- **3D vehicles** use local models selected from TeslaMate's model, model year hints, wheels and paint data. The catalog includes Model S, 3, X, Y, Y L, Cybertruck, Semi and Roadster, with multiple generations for some models. Updated studio lighting reduces glare on dark paint. Without WebGL 2, recognized vehicles use a matching local render. See [model selection and sources](./doc/vehicle-models.md).
- Open **Vehicle details** to preview paint colors or switch cars on a multi-vehicle server. Closing the panel restores the factory paint. Only the last five characters of the VIN are visible by default.
- **Map cards** open directly on the car, charging location or full route. Use **+ / −** to zoom, the target button to reset the view or the expand button for a larger map. On desktop, hold `Ctrl` or `⌘` while scrolling over a card to zoom. On a phone, expand the map to pan.

<table align="center">
  <tr>
    <th>Paint preview</th>
    <th>Fence &amp; pricing</th>
    <th>Charging stats</th>
  </tr>
  <tr>
    <td valign="top"><a href="./screenshots/en/vehicle.webp"><img src="./screenshots/en/vehicle.webp" alt="Paint preview" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/en/charge-pricing.webp"><img src="./screenshots/en/charge-pricing.webp" alt="Fence &amp; pricing" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/en/charge-stats.webp"><img src="./screenshots/en/charge-stats.webp" alt="Charging stats" width="250" /></a></td>
  </tr>
</table>

### Trips and charging

Switch between **Records** and **Stats**. Filter by the last 7 days, 30 days or a custom period. Wide screens show the list and selected record side by side. Select a day with activity in the chart or daily breakdown to open its records.

- In **Trip details**, switch between speed and battery level. Moving along the curve highlights the corresponding location on the route. Open **More data and charts** for power, elevation, speed distribution and, where available, temperature and tire pressure readings.
- In **Charge details**, check the start and end times, energy added, average power and cost. Open **Fence & pricing** to enter a payment for a completed session or set a site name, radius of 20–5,000 meters and rate per kWh.
- **Charging costs** use the recorded payment first, then the original TeslaMate cost, then the geofence estimate. Zero means free. Rate changes recalculate estimates for past sessions missing a cost, across all vehicles on the same backend. In the example above, 36.27 metered kWh at ¥0.90 per kWh gives an estimate of ¥32.64. See [pricing rules and permissions](./doc/charge-pricing.md).
- In **Charging stats**, compare energy, session count, duration and cost. If only some sessions have a price, select **Known cost** to see how many are included. Open **Charging calendar and locations** for the calendar, map and site rankings.

### Themes and wallpaper

Open **Settings → Preferences → Themes and wallpaper** to choose Dark (default), Light, Cyber, Tesla, Indigo or Aurora. Preferences also include text size, language, units and, on supported phones, tab bar appearance.

- Choose an image up to 30 MB. Drag its edges to crop or select **Fit screen**. **Apply wallpaper** saves the crop and original so you can crop again later.
- **Use wallpaper colors** preserves light or dark mode. Preview card effects with the sliders. **Reset** restores 70% opacity and 16 px blur.
- Choose **Delete** and confirm with **Delete wallpaper** to remove both images from the server. Devices on that server return to a solid background on reload.
- On iPhone, **Show on Apple Watch** sends a thumbnail to the paired watch. This setting is off by default and stays on that iPhone.

### Install as a PWA

Open the web app over HTTPS or on localhost. On iPhone, use **Share → Add to Home Screen** in Safari. In desktop Chrome or Edge, use the install button in the address bar. The installed app opens in a standalone window. The mobile tab bar leaves room for the safe area at the bottom of the screen.

## Refresh and Caching

The dashboard requests updates at the intervals below while it is visible. Returning to the foreground triggers another request. You can also use the refresh button at the top of the page.

| Dashboard data | Refresh interval |
| --- | --- |
| Vehicle list, current status and overview | 30 seconds |
| Trips and charging sessions in recent activity | 2 minutes |
| Battery history and activity timeline | 3 minutes |

- **The frontend** uses an in-memory stale-while-revalidate (SWR) cache to show the last result immediately. Lists, details and stats load on demand. The client normally reuses a matching result for 12 seconds, then refreshes older data in the background when you revisit the view. Changing views or filters cancels obsolete requests.
- **Android, iPhone, iPad, and macOS** can display a vehicle summary less than 24 hours old with its sync time. The native app fetches the fleet and selected vehicle status in parallel. With a saved connection it can show fresh readings before the full dashboard loads, even after the summary expires. Changing the vehicle, server, or API key, or removing the connection, clears the previous launch data.
- **Web, PWA and Windows** start vehicle requests while the scripts load. Windows can show the previous battery level, range and sync time for up to 24 hours while WebView2 starts. When connecting a server for the first time, the authentication response can include the first vehicle’s status. Older servers continue to work with separate requests. Maps and history charts load after the vehicle readings appear.
- **Apple Watch** can display the previous battery level and range while it syncs with the paired iPhone. The watch never receives the server API key.
- **The backend** uses `singleflight` to combine duplicate concurrent queries and sets a time to live (TTL) for each cached result. It caches vehicle status for 3 seconds and the overview for 5 seconds, then applies available MQTT readings before responding. Saving pricing changes clears the relevant charging and overview caches.
- **SQL queries** retrieve the latest readings by vehicle and time. The backend fetches overview data in parallel. Trip and charge lists select a page before joining related data. Battery history drops redundant readings while retaining changes and the endpoints of flat sections.
- **Network traffic** uses Gzip compression. Nginx reuses backend connections and caches hashed assets for longer while revalidating the entry page and service worker. The PWA can cache the app interface and previously viewed models. Fresh vehicle readings require a connection.

## Relationship with TeslaMate

Watt a Drive is the client for the TeslaMate CyberUI project. TeslaMate collects and stores vehicle data. The CyberUI backend can run alongside Grafana and has read-only access to TeslaMate’s vehicle records.

```mermaid
graph LR
    A[Tesla API] --> B[TeslaMate]
    B --> C[PostgreSQL]
    C -->|Read-only vehicle data| D[CyberUI backend]
    B -.-> M[MQTT]
    M -.->|Optional| D
    D -->|HTTP API| E[Watt a Drive web and native apps]
```

At startup, the backend attempts to create `ui_settings` for preferences and wallpaper. The first pricing save creates `cyberui_charge_fences` and `cyberui_charge_costs` in the same database. Browsing charge details does not create these tables. The database user needs permission to create the tables and sequences on first save, then read and write the tables and use their sequences.

## Tech Stack

- The backend uses [Go 1.24+](./backend/go.mod), Gin, sqlx, PostgreSQL and optional MQTT.
- The frontend builds with [Node.js 22+](./frontend/Dockerfile) and uses [React 18, TypeScript, Vite, Zustand and Tailwind CSS](./frontend/package.json). Three.js renders vehicles, SVG and ECharts draw charts, and Leaflet, MapLibre GL and the AMap JS API provide maps.
- [Nginx](./frontend/nginx.conf) serves static files and proxies API requests. Both Compose configurations include health checks for the frontend and backend.

## Development Guide

### Local sample data

Install Go 1.24+ and Node.js 22+. Open two terminals at the repository root. In the first, start the backend in mock mode to skip PostgreSQL and MQTT.

```bash
cd backend
go mod download
CYBERUI_SERVER_HOST=127.0.0.1 CYBERUI_MOCK_DATA=true go run ./cmd/server
```

Start the frontend in the second terminal. Vite proxies `/api` to `http://localhost:8080` by default.

```bash
cd frontend
npm ci
npm run dev -- --host localhost
```

Open [http://localhost:5173](http://localhost:5173) and select **Use this site → Test and connect**. Mock mode serves bundled samples, discards writes and returns `403` for the pricing endpoints.

### Connect a real database

Export the `TESLAMATE_DB_*` and optional `TESLAMATE_MQTT_*` variables in the backend terminal. Disable mock mode and run `go run ./cmd/server` from `backend`. The Go process reads environment variables directly. It does not load the repository's `.env` file automatically. When running outside Docker, `CYBERUI_SERVER_PORT` sets the backend port and defaults to `8080`.

### Build and test

Run these commands from the repository root. The browser tests use Chromium and WebKit.

```bash
(cd backend && go test ./...)
cd frontend
npm ci
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

The web build goes to `frontend/dist`. See the [native build guide](./native/README.md) for Windows, Android, macOS, iPhone, iPad and Apple Watch. See the [release guide](./native/RELEASING.md) for tag builds and signing credentials.

### Project Structure

```text
TeslamateCyberUI/
├── backend/
│   ├── cmd/server/        Server entry point and routes
│   └── internal/          cache, config, handler, logger, middleware, model, mqtt, repository
├── frontend/
│   ├── src/dashboard/     Dashboard, records, charts and caching
│   ├── src/vehicle/       Model selection and 3D rendering
│   ├── public/vehicle/    Models, posters and licenses
│   └── tests/             Playwright tests
├── native/                Windows, macOS, Android, iOS, iPadOS, watchOS
├── skill/                 tesla-stats
├── docker-compose.yml
└── docker-compose.build.yml
```

### API Endpoints

When authentication is enabled, send the key in the `X-API-Key` header for routes under `/api/v1`. The `/health` endpoint is public. See the [route definitions](./backend/cmd/server/main.go).

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Backend health check, no authentication |
| GET | `/api/v1/auth/test` | Check the connection and API key |
| GET | `/api/v1/cars` | Vehicle list |
| GET | `/api/v1/cars/:id/status` | Vehicle status |
| GET | `/api/v1/cars/:id/drives` | Trip list |
| GET | `/api/v1/cars/:id/drives/stats_summary` | Trip summary |
| GET | `/api/v1/cars/:id/drives/positions` | Routes across trips |
| GET | `/api/v1/cars/:id/drives/speed_histogram` | Speed distribution across trips |
| GET | `/api/v1/drives/:id` | Trip details |
| GET | `/api/v1/drives/:id/positions` | Route and samples for one trip |
| GET | `/api/v1/drives/:id/speed_histogram` | Speed distribution for one trip |
| GET | `/api/v1/cars/:id/charges` | Charging sessions |
| GET | `/api/v1/cars/:id/charges/stats_summary` | Charging summary |
| GET | `/api/v1/charges/:id` | Charge details |
| GET | `/api/v1/charges/:id/stats` | Charge samples |
| GET, PUT | `/api/v1/charges/:id/pricing` | Read or save geofence and payment settings |
| GET | `/api/v1/cars/:id/stats/overview` | Vehicle overview |
| GET | `/api/v1/cars/:id/stats/soc-history` | State of charge history |
| GET | `/api/v1/cars/:id/stats/states-timeline` | Activity timeline |
| GET | `/api/v1/cars/:id/stats/efficiency` | Efficiency |
| GET | `/api/v1/cars/:id/stats/battery` | Battery statistics |
| GET | `/api/v1/stats/database-size` | Database size in bytes |
| GET, POST, PUT | `/api/v1/settings` | Read settings or update one or more values |
| GET | `/api/v1/background-image/hash` | Wallpaper hash |
| GET, POST, DELETE | `/api/v1/background-image` | Read, upload or delete wallpaper |

## AI IDE Skill

The included [`tesla-stats`](./skill/SKILL.md) skill works with [OpenClaw](https://github.com/openclaw/openclaw) and the coding assistants below. The script requires Python 3 and `requests`. It can query vehicle status, battery history, trips, charging sessions, battery health and efficiency, and read or update UI settings.

<table align="center">
  <tr>
    <th>Commute query</th>
    <th>Traffic analysis</th>
    <th>Trip history</th>
  </tr>
  <tr>
    <td valign="top"><a href="./screenshots/openclaw-commute.webp"><img src="./screenshots/openclaw-commute.webp" alt="Commute query" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/openclaw-traffic.webp"><img src="./screenshots/openclaw-traffic.webp" alt="Traffic analysis" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/openclaw-trip.webp"><img src="./screenshots/openclaw-trip.webp" alt="Trip history" width="250" /></a></td>
  </tr>
</table>

### Supported Platforms

| Platform | Project-level | Global |
| --- | --- | --- |
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Codex (OpenAI) | `.codex/skills/` | `~/.codex/skills/` |
| Gemini CLI | `.gemini/skills/` | `~/.gemini/skills/` |
| Antigravity | `.agent/skills/` | `~/.gemini/antigravity/skills/` |
| Cursor | `.cursor/skills/` | `~/.cursor/skills/` |

### Installation

From the repository root, enter `skill` and choose one command for your platform and installation scope.

```bash
cd skill

# Windows PowerShell
.\install.ps1                          # Interactive mode
.\install.ps1 -Platforms all           # Install for all platforms (project)
.\install.ps1 -Global -Platforms all   # Install for all platforms (global)

# Linux / macOS
bash install.sh                         # Interactive mode
bash install.sh all                     # Install for all platforms (project)
bash install.sh --global all            # Install for all platforms (global)
```

### Post-Install Configuration

Set the API URL in the environment where the assistant runs. Set the API key if the server requires authentication.

```bash
export TESLA_STATS_BASE_URL=http://your-server:8080/api/v1
export TESLA_STATS_API_KEY=your-api-key
```

Try asking “Which trip used the most battery in the past 24 hours?”

## FAQ

### Why can't I connect to the server or database?

Run `docker compose ps` and `docker compose logs --tail=100 backend`. Check whether the backend container can resolve the database host, then check the port, credentials and permissions. With default ports, `http://localhost:8899/health` checks the backend and `http://localhost:8080/api/v1/auth/test` checks the proxy and authentication. The latter requires a key if authentication is enabled.

### Why is AMap unavailable?

Check the network, Web JS API key, domain settings and proxy. For `USERKEY_PLAT_NOMATCH`, verify that the key is for the Web JS API. You can also switch to OpenStreetMap in **Settings → Map service**.

### Why hasn't the location changed since I refreshed?

The timestamp at the top shows when the client fetched vehicle status. The map shows when the position was recorded. The times can differ when the car is asleep or TeslaMate has no new position. Try a manual refresh and check the [refresh intervals](#refresh-and-caching).

### Why can't I save charging prices?

Update the frontend and backend together. Check whether mock mode is enabled and whether the database account can write CyberUI's configuration tables. If the server returns `409`, reload the session and review the latest price before saving again.

## License

The project code and CyberUI's generated Cybertruck model are covered by the [MIT License](./frontend/public/vehicle/VEHICLE-MIT.txt), which permits commercial use and redistribution. The other community models are under CC BY 4.0. Watch meshes and rendered images follow the corresponding vehicle license. Keep the [notices and credits](./frontend/public/vehicle/CREDITS.txt) with any redistribution.

## Acknowledgments

- [TeslaMate](https://github.com/adriankumpf/teslamate) - Excellent Tesla data logging tool
- [Gin](https://github.com/gin-gonic/gin) - Go Web framework
- [React](https://react.dev/) - UI framework
- [Tailwind CSS](https://tailwindcss.com/) - CSS framework
- [ECharts](https://echarts.apache.org/) - Data visualization library
