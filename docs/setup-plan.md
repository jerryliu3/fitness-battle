# Fitness Battle Setup Plan

## Local Development Environment

### Prerequisites

- **Node.js**: v22.x LTS
- **Package Manager**: `pnpm` v9.15.4 (`corepack enable pnpm`)
- **Docker**: Required if running local Supabase emulator

### Initial Setup

```bash
# Clone and navigate to repo
cd fitness-battle

# Install workspace dependencies
pnpm install

# Run type check across all workspaces
pnpm typecheck

# Run test suites across shared and web
pnpm test
```

### Local full-stack checklist (device / simulator — do this every time)

Use this whenever native QA should show **fixture compete data**, **Crew**, **maps / globe**, and live `/api/*` — not an empty account or offline demo shell. Skipping steps here is the usual reason “we set this up before” but data and Mapbox disappear on a new worktree or device session.

#### 1. Backend (Docker)

```bash
pnpm supabase start
pnpm supabase migration up   # or `pnpm supabase db reset` for a clean slate
pnpm supabase status         # copy URL, anon key, service_role key
```

Fixture athletes and seeded rows come from migration `20261019093051_seed_prod_demo_accounts.sql` (not from `seed.sql` alone). After pulling new migrations, run `migration up` or `db reset` — an old local DB looks like “missing data” when new features expect new tables.

#### 2. Environment files (both apps, same worktree)

Create **ignored** locals from the examples (never commit secrets):

| File | Template |
|------|-----------|
| Web | `apps/web/.env.example` → `apps/web/.env.local` |
| Mobile | `apps/mobile/.env.example` → `apps/mobile/.env.local` |

Paste keys from `pnpm supabase status` into **both** files:

- `NEXT_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` — must be the real JWT from status, **not** `public-anon-key` or `your-anon-key` from the example. Placeholder keys force **offline demo mode** on mobile (`offlineMode`) and the API will not treat Supabase as configured.
- `SUPABASE_SERVICE_ROLE_KEY` in **web** `.env.local` (local `service_role` from status) for admin/score paths that need it.

**Turn demo/offline mode off** when using local Supabase (required for fixture hydration):

```bash
# apps/web/.env.local — overrides apps/web/.env.development, which defaults demo ON for `next dev`
NEXT_PUBLIC_USE_DEMO_DATA=false

# apps/mobile/.env.local
EXPO_PUBLIC_USE_DEMO_DATA=false
```

**API host** (must match how the phone/simulator reaches your Mac):

- **Simulator:** `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000` and Supabase `http://127.0.0.1:54621` are fine.
- **Physical device (USB-tethered, always plugged in):** one `DEVICE_HOST` from USB (`en11`, `169.254.x.x`) for Metro, `ip.txt`, `EXPO_PUBLIC_API_URL`, and `EXPO_PUBLIC_SUPABASE_URL` — see [Physical iOS](#physical-ios-device-testing--metro-no-script-url-provided-prevention). Wi‑Fi is optional; you do not need it if you only test over USB.

Restart **`pnpm --filter @fitness-battle/web dev`** and **Metro** after any `.env.local` change; reload the native app so `EXPO_PUBLIC_*` rebundles.

#### 3. Mapbox (native maps, Compete globe, route replay)

Mapbox does **not** work in Expo Go. You need a **development build** (`expo run:ios`, device or simulator) from the worktree whose `.env.local` contains a public token:

```bash
# apps/mobile/.env.local and apps/web/.env.local
EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN=pk.…
NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN=pk.…
```

Use the same **public `pk.` token** in both apps. Route replay WebViews load scenes from `EXPO_PUBLIC_API_URL`; the web server needs `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` there too.

**iOS CocoaPods / SDK download** (one-time per machine, or when Mapbox native deps change): Mapbox’s installer reads a **secret** download token from `~/.netrc` (not from `EXPO_PUBLIC_*`):

```text
machine api.mapbox.com
login mapbox
password YOUR_MAPBOX_SECRET_TOKEN_WITH_DOWNLOADS_READ
```

Optional env override used by some tooling: `RNMAPBOX_MAPS_DOWNLOAD_TOKEN`. After adding Mapbox env or changing the plugin, run `npx expo prebuild --platform ios` (when needed) and `pod install`, then rebuild the dev client. **Metro-only refresh cannot add Mapbox.**

#### 4. Run processes (same worktree you built against)

```bash
pnpm --filter @fitness-battle/web dev          # :3000
pnpm dev:mobile                                 # simulator default :8081
# device: RCT_METRO_PORT=8082 npx expo start --host lan --port 8082  (parallel worktree — do not kill :8081)
```

#### 5. Sign-in (Option A — always)

**Email + password only:** `alice@example.com` / `password123` (see [fixture table](#local-testing-fixture-accounts--always-use-these)). Do **not** use Google, Apple, or a personal email on local Supabase when you expect seeded crews and history.

#### 6. Quick verification (before filing “missing data”)

```bash
# Supabase up
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:54621/auth/v1/health

# Web API up (adjust host if testing from device)
curl -s http://127.0.0.1:3000/api/health

# Fixture user exists
docker exec supabase_db_fitness-battle psql -U postgres -t -c \
  "select email from auth.users where email = 'alice@example.com';"
```

| Symptom | Likely cause |
|--------|----------------|
| Signed in but empty Home / Crew | Wrong account (OAuth/sign-up), `EXPO_PUBLIC_USE_DEMO_DATA` still true, placeholder anon key → `offlineMode`, or web not running on the URL in `EXPO_PUBLIC_API_URL` |
| “Could not connect” on sign-in | `EXPO_PUBLIC_API_URL` / Supabase host ≠ `DEVICE_HOST` used for Metro (`ip.txt`) |
| No globe / course map / “Map access is not configured” | Missing `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN`, Expo Go instead of dev build, or Metro not restarted after env edit |
| `pod install` / Mapbox SDK errors | Missing or invalid `~/.netrc` download token |
| Features missing after git pull | Local DB behind migrations → `pnpm supabase migration up` |

Optional richer Alice field density: `supabase/seeds/alice-field-accounts.sql` (see fixture section below).

### Running Applications

GPS route previews use `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` on web and `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN` on mobile. Native interactive replay loads `/route-scene` from `EXPO_PUBLIC_API_URL`; that deployment needs its web Mapbox token. Apply the existing `20261024000000_activity_routes.sql` migration before deploying route persistence. Older activities need a backfill sync to populate route polylines (`POST /api/fitness/sync` with `provider: "strava", backfill: true` through the existing authenticated flow); ordinary incremental sync may not revisit them. Rows without geometry stay map-free. No precise personal-record segment geometry is currently available.

4D route catalog management lives at `/app/admin` for the existing owner account and requires the server-only `SUPABASE_SERVICE_ROLE_KEY`. Apply `20261028130651_weekly_race_routes.sql`, then `20261028140354_admin_race_route_catalog.sql` before deploying the route features. Admins can import GPX geometry, preview route shape, and edit or deactivate catalog entries. Saves check the observed revision and record an audit entry atomically; assigned competition courses retain their snapshot. Optional Geoapify map matching (raw + matched geometry side by side): see [race-route-map-matching.md](race-route-map-matching.md) and migration `20261222143000_race_route_map_matching.sql`.

#### 1. Web Application (`apps/web`)

```bash
# Start Next.js development server on http://localhost:3000
pnpm --filter @fitness-battle/web dev
```

#### 2. Mobile Application (`apps/mobile`)

```bash
# Start Expo development server
pnpm dev:mobile

# Open on iOS Simulator: press 'i'
# Open on Android Emulator: press 'a'
```

### Database & Migrations (`supabase/`)

```bash
# Start local Supabase instance
pnpm supabase start

# Apply all migrations and reset local database
pnpm supabase db reset
```

When you pull new migrations on an existing local DB (without a full reset):

```bash
pnpm supabase migration up
```

### Local testing (fixture accounts — always use these)

Local Supabase seeds **rich compete, crew, health, and activity data only on fixed fixture identities** created in migration `20261019093051_seed_prod_demo_accounts.sql` (and follow-on seed migrations). **`seed.sql` does not insert athletes**; it documents that migration as the single source of truth.

**Do not use Google, Apple, or your personal email against local Supabase** when you expect seeded standings, crews, or history. OAuth or ad-hoc sign-up creates a **new empty user** in local `auth.users` with no fixture backfill. That looks like “missing migrations” but the DB is fine — you are on the wrong account.

**Always sign in with email + password** using one of these (password for all: **`password123`**):

| Email | Notes |
|--------|--------|
| `alice@example.com` | Default QA athlete; good first choice on device/simulator |
| `test@test.com` | Rich journey / crew focus |
| `bob@example.com`, `carla@example.com`, `dana@example.com` | Additional demo peers |
| `elena@example.com`, `marcus@example.com`, `priya@example.com` | Additional demo peers |

Use **`EXPO_PUBLIC_USE_DEMO_DATA=false`** with local Supabase when `apps/mobile/.env.local` points at `http://<host>:54621` — synthetic accounts are real Auth users with seeded rows, not offline mock mode.

**Required services:** follow the **[Local full-stack checklist](#local-full-stack-checklist-device--simulator--do-this-every-time)** above (Supabase, both `.env.local` files, demo flags off, Mapbox, web + Metro, then Alice sign-in).

Optional extra Alice field/history density (admin SQL, idempotent; not run automatically):

```bash
docker exec -i supabase_db_fitness-battle psql -U postgres < supabase/seeds/alice-field-accounts.sql
```

### Environment Configuration

See the **[Local full-stack checklist](#local-full-stack-checklist-device--simulator--do-this-every-time)** for copy-paste targets (`USE_DEMO_DATA=false`, Supabase keys from `supabase status`, Mapbox `pk.` tokens, device `DEVICE_HOST`).

Strava and other tracker OAuth secrets are optional for core compete QA; stub when unset.

### In-app issue reports

Set `RESEND_API_KEY` and `ISSUE_REPORT_FROM` (a sender on a verified Resend domain) in the web server environment. `ISSUE_REPORT_TO` defaults to `support@overtaek.xyz`. Athlete → Report an issue opens an in-app dialog and sends through the server; no mail app is required. Live sign-in is required. Missing configuration or delivery failures stay visible in the dialog and preserve the report for retry.

### Round lab and production settlement

Open `/admin` (an admin’s Athlete screen links to Round lab). The sandbox copies the current account into isolated React state; Join running, Add 5 km, Advance one day, Close round and Preview results do not dispatch account writes or change the live clock. Reset discards the sandbox.

Production preview/settlement requires a real verified admin session (`3jerryliu@gmail.com` or `alice@example.com`) and server-only `SUPABASE_SERVICE_ROLE_KEY`. Demo sessions cannot use the API. Apply the additive `admin_compete_actions` and `20261020041008_atomic_admin_round_commit.sql` migrations before deployment. Load an athlete UUID, choose due-only settlement or early close, enter a reason and the exact target confirmation. The API checks the preview version, reads existing field membership and real peer totals without invoking athlete-scoped seating RPCs, and calls the service-only `admin_commit_round` transaction. The transaction rechecks the locked account version and commits settlement rows and the before/after audit snapshot together. Activities, sleep nights and unrelated preferences are not rewritten. Early close affects only the selected athlete and records real results; no production clock pin is persisted. No production settlement was executed during implementation.

Failed admin commits roll back the entire settlement and audit insert. A stale preview is rejected under the account row lock. Ordinary account saves now use `save_compete_account`: one transaction checks the loaded version under that same row lock before writing any account tables. Web/native retain their base revision for dirty drafts, stop uploading after conflicts and offer explicit account reload with a local recovery copy. Apply `20261020134420_versioned_compete_account_save.sql` with the server/client rollout. Old builds that omit the base version receive a conflict and must update before saving. No production migration or settlement was executed during verification.

Regular field rosters require `20261020132114_field_roster_verified_totals.sql` before deploying the roster mapper. It extends the existing RPC response with Verified totals/rating while retaining authorization and older response columns. Private Crew fields now total activities directly, matching the removal of manual sharing.

Field-wide production controls require `20261020134920_admin_field_wave_controls.sql` and `20261021013557_respect_closed_field_seating.sql`. The seating follow-up excludes closed solo fields and redirects Crew re-seating to the immediate or scheduled replacement without reopening archived fields. Enter an athlete ID in Round lab, load their active fields, select the sport/field or Crew field, enter a reason and the exact WAVE confirmation. End-only closes all seated athletes at the action instant and schedules renewing athletes for the next normal Eastern Monday–Monday wave. Restart closes at that same instant and starts a disjoint wave immediately, ending next Monday Eastern. Scheduled opt-outs stay out; other sports remain unchanged. The service-only transaction locks the field and all member account rows, checks preview versions, commits every settlement and field change together, and records per-athlete plus field audit snapshots. No global clock change or production action was performed during verification.

The follow-up Compete scenario lab requires `20261021014247_admin_compete_scenarios.sql` and is documented in [admin-scenario-lab.md](admin-scenario-lab.md). It adds configurable activity, registration/renewal, field assignment, overtake direction, latest-results replay and generated-activity cleanup for selected database-backed athletes. Actions use service-only atomic SQL with account/field revision checks; no product clock or animation switches are introduced.

The October 21 feature stack adds immediate activity score milestones, durable personal records, scheduled Crew sessions and weekly field choices. Apply all five additive migrations listed in [feature-stack-2026-10-21.md](reviews/feature-stack-2026-10-21.md) before deploying the combined web/native clients. The same document records thresholds, qualifying-record rules, RSVP/rematch behavior and final local validation. No production migration or action was executed during implementation.

### October 2026 UX cleanup rollout

Apply additive migration `20261023043826_crew_activity_reads.sql` before rolling out Home Crew activity reads. The endpoint reuses active membership authorization and supports both latest-per-member previews and cursor pagination. Run `supabase/tests/crew-activity-reads.sql` against a disposable migrated database to verify authorization and cursor behavior before deployment.

Backend configuration now determines offline preview mode; the legacy demo-data flag does not bypass authentication in configured environments. Seeded synthetic accounts use real Supabase sessions and existing policies. Legacy local caches are backed up before account hydration and can be exported from Account. A backup error blocks the transition rather than discarding local data. Never use production sample-sync or sleep fixtures to claim a live tracker connection.

### Native cleanup and Crew level badges

The October 23 follow-up adds Expo-supported `@react-native-community/datetimepicker` and `@react-native-picker/picker`. Expo Go must match this checkout's SDK; standalone apps need a new binary for native dependencies and the light appearance configuration. The current native portrait renderer is SVG and does not depend on `/arena-scene`.

Apply `20261023154755_crew_member_effort_scores.sql` for Crew level badges. Without it, the roster remains readable and unknown peer badges stay hidden. Run `supabase/tests/crew-member-effort-scores.sql` in a disposable migrated database before rollout. This pass does not apply production migrations or verify the installed device bundle.

### Offline web font builds

Web product and design-study fonts are checked in under `apps/web/src/app/fonts/` with their upstream OFL licenses. Routes use `next/font/local`; ordinary production builds no longer require Google Fonts DNS, CSS or font downloads. WOFF2 assets preserve the existing font families, weights and CSS variables. Update fonts from the official Google Fonts repository and keep the license files together; see the font directory README.

### Private local route fixtures

Run `pnpm --filter @fitness-battle/web exec node scripts/seed-route-files.mjs /absolute/path/activity.gpx /absolute/path/activity.fit` from the repository root. The script uses the production parsers and writes `.local/route-activities.json`, which is ignored by Git. Never commit the supplied GPS files. With `pnpm dev:web`, backend-unconfigured local demo accounts automatically load these fixtures on sign-in or refresh, retaining original dates. Imported rows are labeled local previews and are Open-only, without a tracker connection claim. Supabase-configured and production deployments never serve this development endpoint. Native development uses the same endpoint at `EXPO_PUBLIC_API_URL`.

GPX/TCX/FIT imports now retain detailed GPS coordinates, a simplified preview, bounds and available elevation gain. File uploads remain imported/pending and never establish a live Garmin connection. Native and Expo-web replay pass detailed geometry through the WebView/iframe message bridge, keeping long tracks out of URLs.

### Full-screen sync and movement rollout

The October 24 event stack reuses #316's activity route maps/flyovers and existing scoring/persistence. No migration, native dependency or new environment variable is required. Debug's sync, combo and passed-by options launch the production full-screen UI with isolated local fixtures. Use **Reset debug preview** to restore the loaded account. See [flow contract and verification](reviews/fullscreen-events-2026-10-24/README.md). An updated native JS/binary delivery is required to see the new screens; this source change does not update an already installed app.

### Application startup readiness

Web and mobile mount the application under the existing launch cover. Dismissal
requires account display data, the mounted screen and completion of the full launch
animation on both platforms. On mobile,
a valid account-scoped disk snapshot can satisfy display readiness while the
server revision loads; account writes remain gated until validation completes.
Auxiliary Home/Crew reads warm in parallel and no longer hold the native launch
cover. Web still waits for initial Home/Crew reads, fonts and eagerly loaded images;
native waits for the application container layout. Header avatars, static route previews,
and the Home Crew activity feed load independently of the native launch cover.

Preview and production EAS builds set `EXPO_PUBLIC_TRACE_LAUNCH=true` in
`apps/mobile/eas.json`. For a local Release timing run, set the same variable when
bundling. Once the cover opens, mobile writes `launch-timing-*.json` in its cache
directory with millisecond offsets from JavaScript trace initialization (stage names
only; no account payloads). On a device build, pull the newest file from the app
container via Xcode (**Devices and Simulators** → app → **Download Container** →
`Library/Caches/…/launch-timing-*.json`, exact cache path varies by Expo SDK). Pair
with a screen recording to include the time before JavaScript starts. Request errors
reveal the existing error/retry UI. Home/Crew reads are bounded by transport timeouts.
`useBootLoading` registers essential readiness with the platform boot gate; auxiliary
reads should render cached content and refresh in the background. Once opened, later account
reloads and background refreshes keep the application mounted without replaying
startup. The native safety deadline releases only a stalled animation.

Mobile fonts, authentication and account hydration start concurrently. All four
main tabs already mount eagerly on both navigator implementations. Crew snapshots
and Home crew activity reuse a bounded, memory-only, credential-scoped read cache;
focus/resume revalidates after 60 seconds, successful API/compete writes invalidate
it, and account changes clear it. Home/Compete/Crew standings poll through the
existing account refresh with freshness checks and failure backoff. Likely nested
destinations pre-render after the active screen has had its first frames. See
[performance scan](performance-scan.md) for scope, remaining costs and device checks.


### Session replay samples

Apply `20261025023647_activity_replay_samples.sql` before deploying recorded replay
metrics. Reimport GPS files for sample retention; older routes remain playable.
Native/Expo web need the updated `/route-scene` deployment. No production migration
was run during implementation. See [scope and verification](reviews/session-map-replay.md).

Daily competition waves require all three daily-wave/score-authority migrations through `20261029001132_competition_score_authority.sql` with the matching web/API/native code. The API now requires server-only `SUPABASE_SERVICE_ROLE_KEY` for ordinary score commits. New registrations, including onboarding, queue the next 06:00 Eastern start; renewal starts Monday 06:00 and close remains Monday midnight. Late uploads remain in training but cannot affect a closed competition. See [daily-waves.md](daily-waves.md) and [Docker verification](reviews/daily-waves/local-verification.md) for the schema, rollout and repeatable local tests. No production migration or deployment was performed.

### Local native builds

From `apps/mobile`, `pnpm ios` and `pnpm android` build and launch the native app
using Expo Run. Mapbox requires this native build rather than Expo Go. Put
`EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN` (a public `pk.` token), the desired API URL,
and public account configuration in ignored `apps/mobile/.env.local`. Keep server
secrets out of this file. Local builds load it automatically; restart Metro after
changing it. Generated `ios/` and `android/` projects remain ignored. For iOS,
install Xcode and CocoaPods; `pnpm ios --device` selects a physical device and
may require choosing a signing team in Xcode. EAS profiles are configured separately.

Native EAS profiles explicitly select their development, preview or production
EAS environment. `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN` is configured there as a
sensitive string and is bundled as a public runtime token through Expo extra.
Credential values stay outside Git. EAS builds fail early when the token or native
Mapbox plugin is absent. `RNMAPBOX_MAPS_DOWNLOAD_TOKEN`, when needed by the native
SDK installer, is a separate build-only secret and must never enter Expo extra.

### Effort Score rollout

Apply `20261116090000_effort_account_state.sql` before deploying this scorer. It adds frozen weekly account state and event-reward receipts within existing versioned account/admin commits. On first migrated read the server calibrates from canonical recorded history; legacy score history is retained. Activity and step loading is paginated so a fixed history window cannot truncate lifetime credit. Self-declared volume is optional at onboarding and capped at Master without a verified peak or lifetime credit. Reads derive live provisional scores; only weekly settlement writes official ratings. No production migration was run. Run `supabase/tests/effort-account-state.sql` on a disposable migrated database; it checks migration presence and write permissions, not full transactional concurrency. The TypeScript account tests cover sequential zeros, replay/idempotency, declaration caps and 6/12-month recovery.

For corrections to already settled historical activity, use the shared explicit `replayEffortHistory` operation with canonical facts and the existing audited admin commit. Ordinary sync/read paths intentionally do not rewrite settled history or re-award its lifetime volume. Live corrections in the open week recalculate from current eligible facts. Preserve stored event reward receipts and immutable event places when replaying.

The course preview uses the exact registered wave bounds, including queued waves;
calendar training windows remain independent. Apply
`20261118021226_retire_legacy_milestone_save_guard.sql` with this rollout. It
removes the retired milestone receipt requirement from account saves while
retaining historical receipts and the existing account revision, wave and
server-authority checks. Without it, legacy receipt holders can receive
`account_not_saved` during GET settlement and account writes.

### Existing-athlete Effort backfill

Apply the Effort import and backfill migrations before running the script.
Use Node 22 and run from `apps/web`. Supply the target
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and
`SUPABASE_SERVICE_ROLE_KEY` in the shell or a private environment file. Review
the printed project host, proposed scores, and counts before applying.

```sh
# Set CUTOVER to the chosen Eastern Monday, expressed as an ISO timestamp.
node --env-file=/path/to/target.env scripts/backfill-effort.mjs --start "$CUTOVER"
node --env-file=/path/to/target.env scripts/backfill-effort.mjs --start "$CUTOVER" --apply
```

The dry run does not write. Apply accepts only the current Eastern Monday as the
cutover. Real accounts are eligible regardless of signup date. The preceding 90 days
of eligible recorded training determine the boost and starting credit. A fresh
import confirmed on or after cutover takes precedence. The transaction preserves
locked entry ratings and completed results, and the existing score history
trigger records rating changes. If a save conflicts, rerun with the same
cutover during the same week. Committed accounts are skipped on subsequent runs.

### Physical iOS Device Testing & Metro (`No script URL provided` prevention)

Complete the **[Local full-stack checklist](#local-full-stack-checklist-device--simulator--do-this-every-time)** (env, Mapbox, Supabase keys, Alice) before the Metro/device steps below.

Debug iOS builds set `SKIP_BUNDLING=1` (`main.jsbundle` is omitted) and bake a packager host into `Overtaek.app/ip.txt`. By default React Native's `RCTBundleURLProvider` runs a blocking synchronous `/status` check at launch; on a freshly installed app, iOS holds local-network traffic until the user approves the **Local Network** prompt, causing `/status` to time out and `bundleURL()` to return `nil` (`"No script URL provided"`).

`apps/mobile/plugins/withLocalMetroFallback.js` patches `AppDelegate.swift` so `#if DEBUG && !targetEnvironment(simulator)` reads `RCT_jsLocation` / `ip.txt` + `RCTMetroPort` directly into `RCTBundleURLProvider.jsBundleURL(...)` asynchronously without blocking on `/status`.

#### Parallel simulator + physical device

Use a **separate git worktree** per native line when both run at once. **Do not kill Metro on `:8081`** if a simulator session is using it.

| Target | Typical Metro port | `expo start` |
|--------|-------------------|--------------|
| iOS Simulator (worktree A) | `8081` | `npx expo start --localhost --port 8081` |
| Physical iPhone (worktree B) | `8082` (or another free port) | `RCT_METRO_PORT=8082 npx expo start --host lan --port 8082` |

Build the device binary with the **same** `RCT_METRO_PORT` baked into `Info.plist` (`RCTMetroPort`).

#### Choose one Mac host for **Metro + API + Supabase** on the phone

All of these must use the **same reachable IP/hostname** in the device worktree:

- `Overtaek.app/ip.txt` (from the Xcode bundle script, or re-sign after override)
- `apps/mobile/.env.local` → `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`
- The Metro port in `RCTMetroPort` / `RCT_METRO_PORT`

**USB-tethered device testing (recommended when the phone stays plugged in):** use the Mac’s USB link-local address — it does not require Wi‑Fi or Local Network for Metro.

```bash
DEVICE_HOST="$(ipconfig getifaddr en11 2>/dev/null || ipconfig getifaddr en0)"
# With the cable connected, en11 is usually 169.254.x.x. Use the same value everywhere below.
```

`169.254.x.x` is baked into `Overtaek.app/ip.txt` at **build/install** time. **Shake → Reload does not update `ip.txt`.** If macOS assigns a new USB link-local address (sleep, replug), Metro/env can be right while the app still points at the old IP → “could not connect to development server”. Fix: refresh `DEVICE_HOST`, update `.env.local`, restart Metro, and **`expo run:ios --device`** again (overwrite install; **uninstall not required**). Set `REACT_NATIVE_PACKAGER_HOSTNAME="$DEVICE_HOST"` when starting Metro and when running device builds so `ip.txt` matches.

**Wi‑Fi (`en0`)** is only for setups that test without USB. We briefly switched to Wi‑Fi here only because the USB IP had drifted mid-session, not because USB is unsupported.

After editing `.env.local`, **restart Metro** and **reload the app** so `EXPO_PUBLIC_*` values rebundle.

Set `apps/mobile/.env.local` in the **device worktree**:

```bash
EXPO_PUBLIC_API_URL=http://$DEVICE_HOST:3000
EXPO_PUBLIC_SUPABASE_URL=http://$DEVICE_HOST:54621
EXPO_PUBLIC_USE_DEMO_DATA=false
# …anon keys from `pnpm supabase status`…
```

Sanity checks **in Safari on the iPhone** (replace host with your `DEVICE_HOST`):

- `http://<DEVICE_HOST>:8082/status` → `packager-status:running`
- `http://<DEVICE_HOST>:3000/api/health` → `{"ok":true,...}`

If Metro works but sign-in says **could not connect to the server**, the app is almost always still pointing API/Supabase at a **different host** than `ip.txt` (e.g. Wi‑Fi IP while Metro uses USB). Align `.env.local`, restart Metro, reload.

If the app loads and sign-in works but **data looks empty**, see **Local testing (fixture accounts)** above — use `alice@example.com` / `password123`, not OAuth.

#### Build and run on a physical iPhone (worktree checklist)

1. `pnpm install --prefer-offline` in the device worktree; `npx expo prebuild --platform ios --clean --no-install` + `pod install` when native plugins changed.
2. Start **web** (`pnpm --filter @fitness-battle/web dev`) and **Supabase** (`pnpm supabase start`) from that worktree or the main checkout sharing the same Docker project.
3. Start Metro on the device port, then verify `curl http://$DEVICE_HOST:<port>/status`.
4. Build/install (`expo run:ios --device` or `xcodebuild` + `xcrun devicectl`). Match `RCT_METRO_PORT` to Metro.
5. **Sign in as a fixture account** (`alice@example.com` / `password123`).
6. First launch: unlock the phone; tap **Allow** on **Local Network** if prompted (needed for Wi‑Fi `DEVICE_HOST`; USB `en11` is often enough for Metro/API). Shake → **Reload** once if the first bundle fetch raced the prompt.
