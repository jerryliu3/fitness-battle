# Chrome components — navigation and segments

Companion to [glass chrome migration](./glass-chrome-migration.md) (if present) and [iOS native control scope](../reviews/ios-standard-controls.md).

## Navigation back affordance

| Surface | Component | Glyph | Shell |
| --- | --- | --- | --- |
| Settings / lists / paper | `ScreenHeader` (iOS) | Native `chevron.backward` | System toolbar |
| Settings / lists / paper | `ScreenHeader` inline / Android | `IconButton` `icon="back"` | Solid `card` |
| Map / field / replay HUD | `MaterialBack`, `IconButton` `glass` | Shared `back` icon (chevron-style) | `MapHudBackdrop` + `hud.chrome` |
| Activity route replay | `MaterialBack` on map | Same | Glass HUD |
| Web immersive | `.club-icon-button`, `.focus-broadcast-back` | CSS / SVG per route | `--map-hud-*` |

Do not use the legacy arrow shaft for `back`; the shared `APP_ICON_PATHS.back` is a **left chevron** aligned with SF Symbol `chevron.backward`.

## Dismiss controls

| Context | Use |
| --- | --- |
| Paper sheet / sync review | `MaterialClose` with `glass={false}` |
| Immersive map / floating core | `MaterialClose` (default glass) |
| Modal sheet grip | `FocusSheet` built-in close |

Prefer `MaterialClose` over duplicate `GlassDismissButton` wrappers.

## Segmented controls on paper

Use `FocusSegments` (`compact` for toolbar-sized rows). Do not hand-roll `c.soft` pill tracks unless there is no segment primitive fit.

Audited call sites: crew venue **Group / Individual** (paper card), chart range toggles (already `FocusSegments`).

## Audit backlog

- `journey-space` map header: replace bespoke glass `Pressable` with `IconButton` `glass`.
- `IconButton` `glass`: transparent shell + backdrop only (no double `pillFill`).
- Paper `ChoicePicker`: explicit `glass={false}` on Progress / profile forms.
- Web: keep `BackButton` on paper; `club-icon-button` on HUD only.