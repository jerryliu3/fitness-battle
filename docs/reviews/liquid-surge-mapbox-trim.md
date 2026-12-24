# Liquid surge trim + Mapbox patch (line-count context)

Floating Core sync reuses the **liquid surge** stack (`CourseLiquidRoute`, `evaluateLiquidSurgeSegment`, avatar cushion). The visual is:

1. **Gold ribbon** — full route on `fuel-painted` (no trim). **Muted ahead** via `fuel-ahead`: transparent line + `lineTrimColor` scrim on the not-yet-run span (`courseLiquidScrimTrim`).
2. **Molten wake** — bloom/body/core with `lineTrimColor` + `lineTrimOffset` on ~`LIQUID_SURGE_CONFIG.wakeLengthMeters` behind the tip (`courseLiquidWakeTrim`).
3. **Avatar cushion** — radial glow under the marker while `power > 0`.

## Why a huge patch file but tiny fixes?

`patches/@rnmapbox__maps@10.3.12.patch` is **~1.8k lines** of **pre-existing** forked Mapbox behavior:

- Position-lock replay follow (camera + markers on the GL thread).
- `fuelTrack` + `trimFuelTrail()` so trail trim stays in sync when the JS bridge is not driving every frame.
- Gesture / scrub / bearing edge cases.

That patch landed for compete replay and fueling flows long before the sync surge bug. It is **not** new surface area for each sync fix.

**Composite scrim fix** (post-#1395 device regressions):

| Location | Change |
|----------|--------|
| `course-liquid-surge.tsx` | `fuel-painted` always full gold; scrim on `fuel-ahead`; when `nativeClock`, React omits `lineTrimOffset` so GL-thread `trimFuelTrail` is the only trim driver |
| Mapbox patch (Android + iOS) | `trimFuelTrail` sets scrim + wake offsets from marker projection; monotonic `fuelTrimProgress` (`max` forward / `min` return) |
| `pnpm-lock.yaml` | Patch hash refresh after edit |

Shared helpers live in `packages/shared/src/course-liquid-trim.ts` (`courseLiquidScrimTrim`, `courseLiquidWakeTrim`). **The Kotlin/Swift patch must still mirror those helpers manually** when trim logic changes.

## JS path vs native clock

| Mode | When | Trim driver |
|------|------|-------------|
| JS | Before `fuelTrailClock` arms, or in tests | React re-renders `CourseLiquidRoute` with `lineTrimOffset` |
| Native | Device sync with follow locked (typical) | `trimFuelTrail(marker)` each replay tick |

Both paths must agree on scrim `[tip, 1]` forward and wake `[tip - reach, tip]`. OTA updates JS only; **a new dev client / store build** is required for patch changes.

## Related PRs

- **#1390** — surge trim direction, speed chip dock, onboarding card center, default 1× clock
- **#1386** — pass envelope metres + playback speed chip (introduced)
- **#1385** — locked camera + pass lateral tuning