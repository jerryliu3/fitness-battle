# Liquid surge trim + Mapbox patch (line-count context)

Floating Core sync reuses the **liquid surge** stack (`CourseLiquidRoute`, `evaluateLiquidSurgeSegment`, avatar cushion). The visual is:

1. **Gold ribbon** — completed route from start → athlete (`fuel-painted`, `lineTrimOffset`).
2. **Molten wake** — wider bloom/body/core layers on ~`LIQUID_SURGE_CONFIG.wakeLengthMeters` behind the tip.
3. **Avatar cushion** — radial glow under the marker while `power > 0`.

## Why a huge patch file but tiny fixes?

`patches/@rnmapbox__maps@10.3.12.patch` is **~1.8k lines** of **pre-existing** forked Mapbox behavior:

- Position-lock replay follow (camera + markers on the GL thread).
- `fuelTrack` + `trimFuelTrail()` so trail trim stays in sync when the JS bridge is not driving every frame.
- Gesture / scrub / bearing edge cases.

That patch landed for compete replay and fueling flows long before the sync surge bug. It is **not** new surface area for each sync fix.

**Functional trim fix (#1390)** was intentionally minimal:

| Location | Change |
|----------|--------|
| `course-liquid-surge.tsx` | Shared `courseLiquidPaintedTrim(tip, returning)` — Mapbox trims the *transparent* span, so forward gold is `[tip, 1]` |
| Mapbox patch (Android + iOS) | Mirror painted trim in `trimFuelTrail`; wake stays on JS `lineGradient` (no native liquid trim) |
| `pnpm-lock.yaml` | Patch hash refresh after edit |

Shared helpers live in `packages/shared/src/course-liquid-trim.ts` so JS and reviewers have a single source of truth. **The Kotlin/Swift patch must still mirror those helpers manually** when trim logic changes.

## JS path vs native clock

| Mode | When | Trim driver |
|------|------|-------------|
| JS | Before `fuelTrailClock` arms, or in tests | React re-renders `CourseLiquidRoute` with `lineTrimOffset` |
| Native | Device sync with follow locked (typical) | `trimFuelTrail(marker)` each replay tick |

Both paths must agree on `[tip, 1]` for forward sync. OTA updates JS only; **a new dev client / store build** is required for patch changes.

## Related PRs

- **#1390** — surge trim direction, speed chip dock, onboarding card center, default 1× clock
- **#1386** — pass envelope metres + playback speed chip (introduced)
- **#1385** — locked camera + pass lateral tuning