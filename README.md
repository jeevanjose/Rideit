# rideit

Share the Ride. Split the Cost. Travel Smarter.

RideMate AI is an intercity carpooling project for Kerala. Use two local accounts to demonstrate the real request workflow, or choose **Explore sample rides** on sign-in to open the standalone demo with 15 sample rides.

## What Rideit does

Rideit helps drivers fill empty seats on trips they are already taking and helps passengers find affordable intercity travel. A passenger can join at a highway stop between the driver's origin and destination, see their estimated contribution in rupees, and follow the trip once the driver starts sharing location.

| Role | What you can do |
| --- | --- |
| Passenger | Register with email or phone, set up a profile, search by pickup and drop-off, view driver and vehicle details, request seats, propose a fare, chat, cancel before boarding, track the trip, and leave a review. |
| Driver | Save vehicles and photos, publish a route with stops, departure time, seats and luggage space, review requests and pickup points, accept or decline, validate boarding codes, share live location, and view simulated earnings. |
| Administrator | Manage accounts and restrictions, reply to support tickets with optional issue photos, and view integration health, incidents, and alert delivery status. |

### How a trip works

1. A driver publishes a Kochi → Kozhikode trip with Thrissur as an intermediate stop.
2. A passenger searches from Thrissur to Kozhikode. Rideit matches the stops in travel order and checks capacity on the requested legs.
3. The driver reviews the pickup, drop-off and any fare bid. On acceptance, the BFF checks and reserves capacity inside a SQLite transaction. The passenger receives a private one-time boarding code. Cancelling before boarding releases the reservation.
4. The driver checks the code and shares foreground GPS. The passenger can view the vehicle marker, share an expiring family link, and confirm drop-off. The app records SOS events and can show a route-deviation warning.
5. After drop-off, both participants can review the trip. The wallet shows simulated settlement.

**Fare estimate.** Rideit applies the same fraction to the estimated fuel and toll costs. The fraction is `(booked distance ÷ full route distance) × (booked seats ÷ (offered passenger seats + 1 driver seat))`. For example, with ₹800 fuel, ₹200 tolls, three offered seats and one booked seat over half the route, the estimate is **₹125** (₹100 fuel + ₹25 tolls). The backend uses Google road-leg distances when available and otherwise labels the distance as an estimate.

## Technology stack

| Layer | Technology and role |
| --- | --- |
| Languages | TypeScript and TSX for app and API code, SQL for SQLite schemas and triggers, JavaScript for tooling and tests, JSON for API payloads and configuration, and YAML for CI and Compose. |
| Frontend | Expo, React Native, Expo Router, React Native StyleSheet and Expo vector icons. One app targets web, Android and iOS. |
| Architecture | npm workspaces with Ride Search, Live Trip Tracker and Driver Wallet feature packages and a shared UI package. |
| Backend | Node.js and Express in TypeScript. A dedicated Backend for Frontend (BFF) exposes JSON REST APIs and uses Socket.IO for live updates, with polling as a fallback. |
| Maps and AI | Expo Location, Google Maps, Places and Routes for location and routing when configured. Gemini function calling powers the signed-in assistant through the BFF. |
| CI and packaging | GitHub Actions runs type checks, workspace tests, builds, npm audit and a Compose smoke check. Docker and Nginx are optional for the local demo. |

## Databases, caching and events

| Service | What Rideit stores or uses it for | Where to inspect it |
| --- | --- | --- |
| **SQLite (relational SQL)** | Accounts, sessions, ride offers, requests, support tickets, audit records and durable event queues. Passwords are stored as salted scrypt hashes. | Open `apps/bff/ridemate.sqlite` with a SQLite viewer. Use `DATABASE_PATH` if overriding the database file. |
| **MongoDB Atlas (NoSQL documents)** | `trip_positions` for GPS logs with 24-hour expiry and `trip_reviews` for passenger and driver ratings and comments. | Atlas → Data Explorer → `ridemate` → the relevant collection. Generate data by sharing GPS or reviewing a completed trip. |
| **Redis (cache and event stream)** | A 15-second offer cache and the `<REDIS_PREFIX>:booking-changes` stream. Cache failures fall back to local reads. | Use a Redis client to run `XRANGE <REDIS_PREFIX>:booking-changes - + COUNT 10`, substituting your configured prefix. |

**Change data capture.** SQLite triggers capture booking creation and state changes in the same transaction as the booking write. A worker forwards the records to Redis Streams with retries. Consumers can deduplicate by `eventId`. Socket.IO delivers updates to connected clients.

**Production design.** The running demo uses SQLite. The [architecture diagrams](docs/architecture.md) describe a proposed PostgreSQL deployment with regional failover, plus a proposed Java SOAP adapter for transport-authority verification. See the [progress checklist](PROGRESS.md) for all ten hackathon evaluation areas.

## REST API and assistant functions

The local BFF listens on port `4000` by default. Send JSON for write requests. Protected endpoints use an `Authorization: Bearer <session-token>` header.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Check that the BFF responds |
| POST | `/api/account/register`, `/api/account/login` | Create an account or sign in |
| POST | `/api/account/recover` | Recover access using a recovery code |
| GET / PATCH | `/api/account/me` | View or update your profile |
| PATCH | `/api/account/password` | Change your password |
| GET / POST | `/api/market/offers` | Find or publish rides |
| GET / POST | `/api/market/requests` | List or create booking requests |
| POST | `/api/market/requests/:id/action` | Process booking and trip actions, including acceptance, cancellation and boarding |
| GET | `/api/market/requests/:id/route` | Get the route for an authorized trip |
| POST | `/api/market/assistant` | Send a message to the ride assistant |
| GET / POST | `/api/support/tickets` | List or raise support tickets |
| POST | `/api/support/tickets/:id/replies` | Reply to a support ticket |
| GET | `/api/admin/users`, `/api/admin/incidents` | View accounts or service incidents as an administrator |

The Gemini assistant exposes three read-only tools. `find_rides` searches active offers, `my_requests` looks up the signed-in account's bookings or incoming requests, and `my_offers` checks its published rides and seat availability. The BFF checks account access before returning tool results.

**Demo scope.** Driver verification, payments and wallet payouts are simulated. SOS records an in-app event. Live Gemini, Google Maps services, Atlas sync, Redis Streams and external webhooks depend on their respective configuration. Keep private values in ignored local environment files and use [.env.example](.env.example) and [the Expo environment example](apps/mobile/.env.example) as templates.

## Set up

Use Node.js 24 LTS or a newer compatible release, npm, and Git. From this folder, install the workspace dependencies.

~~~powershell
npm.cmd ci
~~~

No Docker or cloud account is needed for the local account workflow. The Express BFF stores the database in `apps/bff/ridemate.sqlite`. Use test credentials on the local HTTP server.

### Demonstrate service alerts

1. Sign in at `http://localhost:8082/admin-login` and open **Service monitoring**. The **Service incidents** card updates every five seconds. Redis and MongoDB incidents show an ID, timestamps, and webhook delivery status.
2. To receive messages externally, create an incoming webhook in a private demo channel. In the project-root `.env`, set `ALERT_WEBHOOK_PROVIDER=slack` or `ALERT_WEBHOOK_PROVIDER=discord` and set `ALERT_WEBHOOK_URL` to the channel webhook URL. Restart the backend. Keep the webhook URL in the ignored `.env`. [Slack setup](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks) · [Discord webhooks](https://docs.discord.com/developers/resources/webhook)
3. With the local Memurai Redis instance running and the dashboard showing Redis connected, run this from the project folder to intentionally stop the local Redis instance for the demo:

   ~~~powershell
   .\.local\redis\memurai-cli.exe -h 127.0.0.1 -p 6379 SHUTDOWN
   ~~~

4. Wait for **Redis unavailable** and an **Open** incident. You can still search for rides using the local cache. The backend terminal records `service_unavailable` with the same incident ID. If configured, the channel receives an outage message.
5. Restart Redis with the Windows command under **Optional integrations** below. The same incident changes to **Recovered** and the channel receives a recovery message. The web app and backend can stay open during the Redis stop and restart.

### Enable the live rideit assistant

1. Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/api-keys).
2. In the project-root `.env`, set `GEMINI_API_KEY=your_key_here`. Restart the Express backend.
3. Sign in and open the sparkle button at the bottom right. Try **Find rides for my selected route** or **Check my booking requests**.

The backend sends your chat and limited route or request summaries to Gemini to generate answers. Expo connects to the Express API, and Express reads SQLite. The assistant tools look up rides and requests. Booking actions stay in the normal app screens.

### Set up the local administrator

Set `RIDEIT_ADMIN_PASSWORD` to a unique password of at least 16 characters in the ignored root `.env.admin-local` file, then run `npm.cmd run admin:create -w @ridemate/bff`. Save the password in your password manager. The bootstrap command creates `admin@rideit.com` once in the SQLite database selected by the backend. Open the standard sign-in page and use the admin email to enter the management dashboard.

Administrators can search member accounts, review saved vehicles, edit public profile fields, restrict access, disable sign-in, and reset passwords. Restrictions block new rides and bookings. Disabling a member or resetting their password revokes existing sessions. Admin changes are recorded in the SQLite `admin_audit` table.

Use **Administrator sign-in** on the sign-in page or visit `/admin-login`. Signed-in members raise tickets in **Support** with an optional issue photo. The administrator opens **Support tickets** to see the complaint, attached photo, and customer contact card, then replies in-app. Members can read replies in **My support tickets**.

**Profile** shows the member’s Rideit ID and join date. IDs start with `RD` and four random digits. The two-letter prefix advances when all numbers under it are assigned. Existing accounts receive an ID automatically, and their join date is shown as unavailable if it was never recorded. **Change password** requires the current password and signs out other sessions.

## Run with Docker

Start Docker Desktop. From the project root in PowerShell, run:

~~~powershell
docker compose up --build -d --wait
docker compose ps
~~~

Open http://localhost:8080. The web app and API use the same address, and Nginx forwards API and Socket.IO traffic to Express. MongoDB and Redis run on a private Compose network. The local Compose setup uses unauthenticated database containers intended for this demo.

SQLite, MongoDB, and Redis use named volumes. The Docker stack starts with its own SQLite file, so create a driver and passenger account the first time you use it. Your existing `apps/bff/ridemate.sqlite` stays available through the npm workflow.

~~~powershell
docker compose logs -f bff
docker compose exec mongo mongosh ridemate
docker compose exec redis redis-cli XRANGE ridemate-docker:booking-changes - + COUNT 10
docker compose down
~~~

In the Mongo shell, run `db.trip_positions.find().limit(5)` after sharing GPS on an accepted ride, or `db.trip_reviews.find().limit(5)` after rating a completed trip. `docker compose down` stops the stack and keeps the volumes.

For Google Maps on Docker web, put the web API key in the root `.env`, allow the Docker web origin in Google Cloud, and rebuild. Compose reads the public Maps key during the web build. To test Expo Go against Docker on trusted Wi-Fi, set `RIDEMATE_WEB_BIND_IP=0.0.0.0` and `WEB_ORIGIN=http://<PC-LAN-IP>:8080` in the root `.env`. Restart Compose, set `EXPO_PUBLIC_API_URL=http://<PC-LAN-IP>:8080` in `apps/mobile/.env`, and start Expo on the host.

## Start locally

Open two PowerShell terminals at the project root. Start both processes for account sign-in, or start Expo alone for the sample mode.

~~~powershell
# Terminal 1
npm.cmd run dev:backend

# Terminal 2 for web
npm.cmd run dev:web
~~~

Open the URL printed by Expo. Restart any old Metro server after installing the location and secure storage dependencies.

1. Create a driver account and add a vehicle. Save the one-time recovery code shown during registration. The code replaces email or SMS delivery in the local build.
2. Open **Rider → Publish a ride**, select a vehicle, enter the highway route, pickup, seats and costs, then publish. The ride begins active.
3. In another browser window or device, create a passenger account. Pick a **Pickup** and **Drop-off**, then search the selected cities and date. Choose a suggested landmark, enter another landmark, or use your current GPS position for pickup. Preview the pin to check it before booking. Open a ride and send a request with an optional fare bid.
4. In the driver session, open **Rider → Requests and trips**, review the pickup, drop-off and bid, then accept or decline. The passenger sees updates via Socket.IO with polling as a fallback.
5. Open the accepted request as the driver, tap **Start sharing GPS**, and grant location access. Leave the request open while sharing. Select **Directions to pickup** to open Google Maps. At the meeting point, select **Arrived at pickup**, then **Start trip** once the passenger has boarded. The directions button switches to the drop-off. The passenger can follow the live marker, share a read-only link, and confirm drop-off once the trip starts. Route guidance and road ETA are shown in Google Maps.

Routes match ordered city stops. Selecting the route endpoints suggests intermediate pickups from Google Maps when available, with saved highway corridors as a fallback. The driver can edit the suggested stops and add a detour before publishing. Passengers choose the pickup and drop-off for their segment. Fuel and toll shares use the booked distance divided by the published route distance, multiplied by the booked seats divided by the offered seats plus the driver. The backend uses stored Google Maps leg distances when available, and labels distance estimates otherwise. The account workflow keeps phone numbers and residential addresses out of offers and requests. Newly listed vehicles show verification pending.

### Expo Go

On trusted Wi-Fi, set `HOST=0.0.0.0` in the project-root `.env` and start or restart the BFF with `npm.cmd run dev:backend`. In a second terminal, run `npm.cmd run dev:mobile` to start Expo Go in LAN mode and show the QR code. Android can scan in Expo Go. iOS uses the Camera app and requires the same Expo account in the CLI and Expo Go. Sign in on the PC with `npm.cmd exec -w @ridemate/mobile -- expo login`. [Expo device setup guide](https://docs.expo.dev/get-started/set-up-your-environment/)

The phone uses the Metro host for API requests on port 4000 by default. If you use a different port, set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` using that computer's LAN IP. Family links served from a private LAN address work for recipients who can reach that LAN. Do not expose the local HTTP server to the internet. A public deployment needs HTTPS.

### Google Maps

- For address autocomplete and in-app road ETAs, enable **Places API (New)** and **Routes API** in Google Cloud. Set a restricted `GOOGLE_MAPS_SERVER_API_KEY` in the project-root `.env`, then restart the backend. The key is separate from the frontend map key. Signed-in passengers can select Google address suggestions, or tap to move a pin on a native map or configured Google web map.
- Once a driver shares GPS on an accepted ride, the app requests a traffic-aware estimate approximately every 45 seconds. It switches the destination after **Start trip**. Route lines render on Google map surfaces. Foreground tracking still works without a server key, with directions available in Google Maps.

- **Web.** In `apps/mobile/.env`, set `EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY` to a Maps JavaScript API key restricted to your web origins and restart Expo. You can optionally configure `EXPO_PUBLIC_GOOGLE_MAPS_WEB_MAP_ID` for your own map styling. The app uses Google's demo map ID by default. Web uses OpenStreetMap when no Google key is set. [Google Maps web setup](https://developers.google.com/maps/documentation/javascript/get-api-key)
- **Android.** Expo Go uses Google Maps. For a custom build, set `GOOGLE_MAPS_ANDROID_API_KEY` with the appropriate Android app restrictions. [Expo native Google Maps setup](https://docs.expo.dev/versions/v58.0.0/sdk/map-view/)
- **iPhone.** For the embedded Google Maps view, set `GOOGLE_MAPS_IOS_API_KEY` for a custom Expo build. The default app identifier is `com.ridemateai.app`. iPhone Expo Go uses Apple Maps for the embedded preview and can open the latest pin in Google Maps. [Expo iOS setup](https://docs.expo.dev/versions/v58.0.0/sdk/map-view/#ios)

Check the API at http://127.0.0.1:4000/health.

~~~powershell
Invoke-RestMethod http://127.0.0.1:4000/health
~~~

The API returns HTTP 200 with `{"status":"ok","service":"ridemate-bff"}`.

### Optional integrations

- The search cache keeps offer and seat availability results for 15 seconds. Acceptance clears the seat cache and always checks capacity against SQLite inside the booking transaction.
- Set `REDIS_URL` in the root .env to use the shared offer cache and publish SQLite booking status changes to the Redis Stream `<REDIS_PREFIX>:booking-changes`. The worker retries and publishes at least once. Consumers should deduplicate on `eventId`.
- This Windows workspace can run Memurai Developer for local Redis. If it has been set up under `.local/redis` and is stopped, start it from the project root with PowerShell:

  ~~~powershell
  $redisDir = Join-Path (Get-Location) '.local/redis'
  Start-Process -FilePath (Join-Path $redisDir 'memurai.exe') -ArgumentList 'rideit.conf' -WorkingDirectory $redisDir -WindowStyle Hidden
  ~~~

  Use `REDIS_URL=redis://127.0.0.1:6379` in `.env`. This setup listens only on the PC and stores Redis data under `.local/redis/data`. [Memurai Developer package](https://www.nuget.org/packages/MemuraiDeveloper/4.1.7)
- Set `MONGODB_URI` in the root .env using your Atlas driver connection string. Give the database user access to the `ridemate` database and allow the backend's network address in Atlas. Restart the BFF. Open **Atlas → Data Explorer → ridemate → trip_positions** after a driver shares GPS on an accepted trip. Filter by `ride` and sort by `recordedAt` to see the route log. GPS history expires after 24 hours. [Atlas driver connection guide](https://www.mongodb.com/docs/atlas/connect-your-application/)
- After confirming drop-off, both participants can submit a star rating and optional comment from **My trips → Trip review**. Look in **trip_reviews** and filter by `reviewerRole` for passenger or driver reviews. Reviews queue in SQLite and sync when MongoDB is available.
- Open **Profile → RideMate activity** to check cache hits and MongoDB sync counts. These are measured since backend startup.
- Set `SPONSOR_TITLE` and `SPONSOR_DETAIL` to show a managed sponsor card. Campaign billing requires a provider.
- Configure a public provider-managed relay in `apps/mobile/.env` to enable the accepted-trip call button. Call routing requires a telephony provider. SOS records an in-app event and does not dispatch emergency services.
- The route-corridor alert uses an approximate city-to-city corridor. The standalone sample mode has demo assistant responses. The signed-in assistant uses Gemini when the backend key is configured.
- The deployment and Java/SOAP verification diagrams are in [docs/architecture.md](docs/architecture.md).

## Verify

~~~powershell
npm.cmd run typecheck
npm.cmd run build:backend
npm.cmd run build:web
npm.cmd run test --workspaces --if-present
~~~

## Workspaces

| Path | Role |
| --- | --- |
| apps/mobile | Expo Router app for web, Android, and iOS |
| apps/bff | Express REST backend for frontend |
| packages/ride-search | Ride cards, route and intermediate pickup matching |
| packages/live-tracker | Demo trip progress, safe arrival, and SOS |
| packages/wallet | Simulated balance, activity, and payout |
| packages/ui | Shared colors, icons, buttons, forms, and status components |

Each feature package accepts data and callbacks from the app. Run a package's tests with `npm.cmd test -w @ridemate/ride-search`, `npm.cmd test -w @ridemate/live-tracker`, or `npm.cmd test -w @ridemate/wallet`.

