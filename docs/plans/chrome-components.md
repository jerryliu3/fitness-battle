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

## Deep audit (December 2026)

**Fixed in chrome stack (#1355–#1357)**

- Chevron `back` glyph in `@fitness-battle/shared` product icons.
- Crew venue **Group / Individual** → `FocusSegments` `compact`.
- `IconButton` `glass`: transparent shell, `hud.chrome` border only, `overflow: hidden`.
- `MaterialClose` `glass` prop; sync review uses `glass={false}`.
- Paper `ChoicePicker` on Progress (`performance-space`) and profile gender picker.
- `journey-space` HUD back → `IconButton` `glass`.
- `ReplaySpeedControl` trigger: transparent under `MapHudBackdrop`.
- Field expanded **Events & standings** chip: no stacked rgba fill under HUD chrome.
- Removed unused `GlassDismissButton` (`screen-header`).

**HUD map menus (December 2026, #1358)**

- Journey **layer** and **horizon** pickers use `AnchoredMenu` `variant="glass"` (modal anchored menus, not inline panels).
- Compete **GraphOptions** and immersive **CourseOptions** / **LayersMenu** triggers use transparent HUD chrome + glass menu surface.
- `ChoicePicker` `glass={true}` trigger matches the same transparent shell contract.

**Still intentional / follow-up**

- Journey date **prev/next** in the center capsule uses `back` / `forward` (calendar stepping, not screen back).
- `ChoicePicker` defaults to `glass={true}`; add `glass={false}` when new pickers land on paper cards.
- Web HUD vs paper backs remain route-specific (`.club-icon-button` vs settings chrome).
- **HUD shell parity (December 2026):** `FieldViewSwitcher`, compete field header chip, and floating `FieldTimeline` use transparent shells + `MapHudBackdrop` (no stacked tint under chrome).
- **Glass menus:** `AnchoredMenu` `variant="glass"` uses `MapHudBackdrop` `tinted` only; compete `FieldViewSwitcher` (native + web `.map-hud-menu-panel`) matches journey/replay HUD menus.