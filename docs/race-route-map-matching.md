# Race route map matching (Geoapify)

Non-destructive snapping for **`public.race_routes`** catalog geometry. Raw `coordinates` stay immutable except through explicit admin saves; matched output and QA metrics live in parallel columns.

## Weekly event route library (production ingest)

Famous running and cycling courses ship as `event-{running|cycling}-*` rows in `public.race_routes` with `compete_sport` set so weekly venue shuffle keeps cycling courses off running events.

1. Apply `supabase/migrations/20261222220000_race_route_compete_sport.sql` (included in main CI migrate).
2. Regenerate the fixture when staging GPX changes: `node packages/rankings/scripts/build-event-route-catalog.mjs` (also refreshes `packages/shared/fixtures/weekly-race-route-pins.json` for welcome/home globe pins).
3. **Production** — merging `packages/shared/fixtures/event-race-route-catalog.json` to `main` runs `.github/workflows/supabase-migrate.yml`, which upserts active routes (`match_status: pending`, raw geometry usable immediately). Manual: `node packages/rankings/scripts/push-event-route-catalog.mjs --db-url "$DATABASE_URL"`.

Audit staging (optional): `node packages/rankings/scripts/audit-route-library.mjs` writes GPX under `packages/rankings/fixtures/route-library-staging/` (gitignored; not required at runtime).

## Prerequisites

1. **Migration** — apply `supabase/migrations/20261222143000_race_route_map_matching.sql` to your Supabase project (`supabase db push` or deploy migrations).
2. **Geoapify** — create an API key at [geoapify.com](https://www.geoapify.com/).
3. **Env (local)** — in `apps/web/.env.local`:
   - `GEOAPIFY_API_KEY=…`
   - `SUPABASE_SERVICE_ROLE_KEY=…` (admin route writes)
   - `NEXT_PUBLIC_SUPABASE_URL=…`
4. **Env (Vercel)** — same `GEOAPIFY_API_KEY` on Production / Preview / Development (server-only secret). Redeploy after adding.

## Admin UI

1. `pnpm dev` from repo root → sign in as catalog owner → **Athlete / Admin** → **Routes**.
2. Edit a saved route → pick **Match mode** → **Snap to roads (Geoapify)**.
3. **Compare raw vs matched** — one Mapbox overlay (gray = raw, gold = snapped) after matching.
4. Status:
   - `matched` — `active_geometry_source = matched`; future wave assignments snapshot display geometry.
   - `flagged` — matched geometry stored for review; production keeps **raw** until **Use matched geometry in compete** (or `POST /api/admin/routes/activate-match`).
   - `failed` — raw unchanged.

Editing raw coordinates resets match fields to `pending`.

## HTTP API (same logic as UI)

`POST /api/admin/routes/match` (admin session cookie)

**Single route:**

```json
{ "routeId": "central-park-loop", "mode": "walk" }
```

**Several routes:**

```json
{ "routeIds": ["central-park-loop", "marin-headlands-loop"], "mode": "hike" }
```

**All active catalog routes:**

```json
{ "allActive": true, "mode": "walk" }
```

**Admin Routes** also has **Snap all active routes** on the catalog card (same API).

Modes: `walk` | `hike` | `bicycle` | `road_bike` | `drive`.

## CLI (batch / automation / agents)

From repo root:

```bash
cd apps/web
pnpm exec tsx scripts/match-race-routes.ts --id central-park-loop --mode walk
pnpm exec tsx scripts/match-race-routes.ts --id route-a,route-b --mode bicycle
pnpm exec tsx scripts/match-race-routes.ts --active --mode walk
pnpm exec tsx scripts/match-race-routes.ts --catalog --mode walk
```

Stdout is TSV: `routeId<TAB>status`. Exit code `1` if any route failed.

To re-run matching after changing raw GPS, save the route in admin (or update coordinates), then match again — provider is swappable via `MapMatcher` in `packages/shared/src/map-matching`.

## Schema reference

| Column | Purpose |
|--------|---------|
| `coordinates` | Immutable raw catalog GPS (admin source of truth) |
| `matched_geometry` | Snapped line (`[[lng,lat],…]`), same validation as raw |
| `match_status` | `pending` \| `matched` \| `flagged` \| `failed` |
| `match_metrics` | QA JSON (points, unmatched ratio, distance delta, flags) |
| `active_geometry_source` | `matched` only when `match_status = matched` |

Display geometry for new weekly assignments: `effectiveRaceRouteCoordinates()` / SQL `private.race_route_display_coordinates()`. `competition_route` and `registeredCompetitionVenue` use display geometry when **creating** a new `weekly_event_venues` row.

### Refresh in-progress competitions (testing)

After snapping catalog routes, frozen rows for the **current Eastern week and any not-yet-ended week** can be updated without touching past weeks:

- **Waves admin:** **Apply catalog map to in-progress weeks** (all) or **Apply catalog map to this wave** (one wave).
- **API:** `POST /api/admin/routes/refresh-snapshots` with optional `{ "waveStart": "<iso>" }`.

Requires migration `20261222160000_competition_route_display_geometry.sql` (`admin_refresh_frozen_route_snapshots`).

## Asking an agent to match routes

Provide route id(s) from `race_routes.id` and mode. The agent can:

- Run the CLI above against your env, or
- Call the admin match API if you are signed in locally, or
- Extend `matchRaceRouteCatalogEntries` with another provider implementing `MapMatcher`.