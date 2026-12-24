# Liquid surge trim + Mapbox patch (line-count context)

Floating Core sync reuses the **liquid surge** stack (`CourseLiquidRoute`, `evaluateLiquidSurgeSegment`, avatar cushion). The visual is:

1. **Gold ribbon** — completed route from start → athlete (`fuel-painted`, `lineTrimOffset` via `courseLiquidPaintedTrim`).
2. **Muted ahead** — full-width scrim layer (`fuel-ahead`, `lineColor` only; no trim).
3. **Molten wake** — bloom/body/core on ~`LIQUID_SURGE_CONFIG.wakeLengthMeters` behind the tip (`courseLiquidWakeTrim`).
4. **Avatar cushion** — radial glow under the marker while `power > 0`.

## Why a huge patch file but tiny fixes?

`patches/@rnmapbox__maps@10.3.12.patch` is **~1.8k lines** of **pre-existing** forked Mapbox behavior:

- Position-lock replay follow (camera + markers on the GL thread).
- `fuelTrack` + `trimFuelTrail()` so trail trim stays in sync when the JS bridge is not driving every frame.
- Gesture / scrub / bearing edge cases.

That patch landed for compete replay and fueling flows long before the sync surge bug. It is **not** new surface area for each sync fix.

**Wake jitter fix (#1397)** — gold trim on `main` (#1395) is unchanged; target is molten wake only:

| Location | Change |
|----------|--------|
| `course-liquid-surge.tsx` | When `nativeClock`, drop JS `lineGradient` on liquid layers and omit `lineTrimOffset` so native owns wake trim; keep `fuel-painted` as on `main` |
| Mapbox patch (Android + iOS) | `trimFuelTrail` also sets wake `line-trim-offset` on `liquid-*`; monotonic `fuelTrimProgress` |
| `pnpm-lock.yaml` | Patch hash refresh after edit |

Shared helpers: `packages/shared/src/course-liquid-trim.ts`. **Kotlin/Swift must mirror wake trim manually** when that helper changes.

## JS path vs native clock

| Layer | JS (`nativeClock` false) | Native (`nativeClock` true) |
|-------|--------------------------|-----------------------------|
| `fuel-painted` | React `lineTrimOffset` | `trimFuelTrail` → `fuel-painted` |
| `liquid-*` wake | `lineGradient` from JS `tip` | `lineTrimColor` + `trimFuelTrail` → `liquid-*` (no JS gradient) |

OTA updates JS only; **a new dev client / store build** is required for patch changes.

## Validation before a store build

| Step | Proves | Needs device binary? |
|------|--------|----------------------|
| `pnpm --filter @fitness-battle/shared exec vitest run src/course-liquid-trim.test.ts` | Trim math | No |
| `pnpm --filter @fitness-battle/mobile exec vitest run src/ui/course-liquid-wake-styles.test.ts` | JS stops fighting native when `nativeClock` | No |
| Dual-clock canvas (wake jitter hypothesis) | Why two clocks flicker; not proof the patch works on Mapbox | No |
| Floating Core sync on **current** TestFlight | Gold already correct; wake jitter reproduces on `main` | Yes (existing build) |
| Floating Core sync after **#1397** merge + **EAS iOS** build | Wake follows marker via native `trimFuelTrail` on `liquid-*` | Yes (new build) |

**Local Mac (optional):** `expo run:ios --device` from a worktree with `pnpm install` exercises the same patch as EAS without TestFlight submission; it still compiles native code once.

Agent cannot assert the wake fix is correct on Mapbox GL until that last row passes on your phone.

## Related PRs

- **#1395** — gold trim direction + wake gradients on JS path
- **#1397** — native wake trim + stop JS/native fight on liquid layers
- **#1390** — speed chip dock, onboarding card center, default 1× clock