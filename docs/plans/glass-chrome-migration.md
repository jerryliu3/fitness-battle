# Glass chrome migration — plan and HUD contract

Phased rollout for material / frosted glass controls (iOS system material and Liquid Glass where available, Android and web parity). Production tokens stay in `packages/shared/src/appearance.ts` and web CSS variables. This document is the **HUD contract** for Phase 0; later phases implement navigation bars, menus, and immersive backs.

Related: [design guide — Search, text entry, and pickers](../design-guide.md#search-text-entry-and-pickers), [iOS native control scope](../reviews/ios-standard-controls.md), [appearance audit — glass dismiss chrome](../reviews/appearance-audit/README.md).

## When to use which surface

| Surface kind | Use when | Native / web mechanism | Body readability |
| --- | --- | --- | --- |
| **Glass HUD** | Floating control or menu over **live** content (map, field, replay, scrolling canvas underneath) | Mobile: `MapHudBackdrop` → `MaterialPanel` (iOS UIKit blur when binary includes `AnchoredChoice`). Web: `--map-hud-*` and `backdrop-filter` | Label text uses `mapHud` ink/muted; keep contrast on busy backgrounds |
| **Card menu (`variant="card"`)** | Dropdown over **paper** (settings, lists, Home/Progress filters on opaque canvas) | `AnchoredMenu` solid `card` + elevation | Same as cards on `paper` |
| **System menu (`systemMenu`)** | Short choice lists on **iOS** when `AnchoredChoice` is linked | `SystemChoice` / `UIMenu` on native button | Menu is system-presented; **trigger** stays opaque or lightly styled—do not rely on custom glass under the full-bleed native control |
| **Opaque sheet** | Forms, searchable long lists, activity detail, auth | `FocusSheet` / Radix `Sheet` with solid `paper`/`card` body | Required for text fields and dense copy |
| **Primary CTA** | Commit actions | `FocusButton` / `.fb-btn` (Medal Gold) | Always solid |
| **Tab bar** | Primary app navigation | iOS: `NativeTabs` system material. Android fallback + web: floating bar (target: glass parity in a later phase) | Icons/labels on navigation tokens |

**Do not** apply glass to: primary gold buttons, admin chrome, toasts, setting rows, lane capsule SVG scenery, or sheet **content** panels.

## Primitive defaults (mobile)

| Primitive | Prop | Default | Glass candidate context |
| --- | --- | --- | --- |
| `IconButton` | `glass` | `false` | Map / compete / replay HUD; use `primary` for gold play; `dotted` for Home add affordance |
| `AnchoredMenu` | `variant` | `"card"` | Pass `"glass"` only when anchored over map/field/replay |
| `ChoicePicker` | `glass` | `true` | Prefer `glass={false}` on paper screens (prefs, leaderboards, effort charts); keep `systemMenu` on iOS when ≤ native menu limit |
| `ChoicePicker` | `systemMenu` | `true` | iOS uses native menu when module present; fallback is anchored menu |

In-code JSDoc on `IconButton`, `AnchoredMenu`, `ChoicePicker`, `MapHudBackdrop`, and `MaterialPanel` points here.

Web parallels: `.club-icon-button` / `.map-hud-control` for HUD; `.training-sport-menu-panel` and comboboxes stay **opaque** unless explicitly over map (later phase).

## Token map

| Role | Shared (`appearance.ts`) | Web CSS |
| --- | --- | --- |
| HUD fill (translucent) | `mapHudSurface` | `--map-hud-fill` |
| HUD edge | `mapHudBorder` | `--map-hud-edge` |
| HUD secondary text | `mapHudMuted` | `--map-hud-muted` |
| Tab bar tint | `surfaceNavigation` | `--app-surface-navigation` (via theme) |
| Sheet body | `surfaceCanvas` / `surfaceCard` | `--app-surface-canvas`, `--app-surface-card` |
| Dimming overlay | `overlay` (semantic) | `--sheet-overlay-scrim`, `--sheet-overlay-blur` in `globals.css` (`.sheet-overlay`) |

Reduced transparency: web downgrades `--map-hud-blur` in `globals.css`; iOS `MaterialPanel` falls back to `fallbackColor` when Reduce Transparency is enabled.

## Rendering tiers (capability matrix)

Product glass is **not** `expo-blur`. Mobile HUD uses the in-repo `AnchoredChoice` native module (`MaterialPanel`, `SystemChoice`) when the installed binary includes it; otherwise callers see translucent fallbacks. Web uses CSS `backdrop-filter`.

| Tier | When it applies | What the user sees | Implementation |
| --- | --- | --- | --- |
| **A — Native material** | iOS build with `AnchoredChoice` linked; Reduce Transparency **off** | Real frosted glass (iOS 26+: `UIGlassEffect`; earlier: `systemUltraThinMaterial`) | `material-panel.ios.tsx` → `UIVisualEffectView` in `AnchoredChoiceModule.swift` |
| **B — Translucent fallback** | Android; web inside React Native; iOS binary **without** `AnchoredChoice`; iOS Reduce Transparency **on** | Semi-opaque fill (`fallbackColor` / `mapHudSurface` tint), no live blur | `material-panel.tsx` plain `View`; `MapHudBackdrop` may stack light-mode tint |
| **C — Web CSS glass** | Browser supports `backdrop-filter` and user has no reduced-transparency preference | Blurred HUD chrome | `globals.css` / `club.css` `--map-hud-blur`, `.map-hud-control`, `.club-icon-button`, `.phone-tabs` |
| **C′ — Web reduced transparency** | `prefers-reduced-transparency: reduce` | Solid card-like HUD | `--map-hud-blur: none`, opaque `--map-hud-fill` |

| Control | iOS (tier A) | iOS fallback / Android (B) | Web (C / C′) |
| --- | --- | --- | --- |
| HUD buttons / menus | `MaterialPanel` in `MapHudBackdrop` | Same API, tier B appearance | `.map-hud-control`, `.club-icon-button` |
| Short pickers | `SystemChoice` (`UIMenu`) when module present | `ChoicePicker` + `AnchoredMenu` | Solid combobox / chip panels (HUD glass only in later phases) |
| Tab bar | `NativeTabs` `blurEffect` | `PhoneTabBar` translucent bar (no blur today) | Floating `.phone-tabs` with blur |
| Stack back (supported routes) | `Stack.Toolbar` / system material header | Inline solid `IconButton` | `ui-back-button` solid; `club-icon-button` on some routes |
| Sheets | `FocusSheet` opaque body; dim overlay | Same | Radix sheet; unified `.sheet-overlay` (Phase 0) |
| Wheel / date pickers | `DateTimePicker` / `Picker` in `PickerSurface` with `MaterialPanel` sheet | Platform dialogs | Browser-native fields |

**OTA vs binary:** Tier A and native `UIMenu` / Liquid Glass back require a **current iOS binary** with `AnchoredChoice`. JavaScript-only updates can change *when* props request glass but cannot upgrade tier B → A on an old install.

**Do not** adopt `expo-blur` on iOS for controls already covered by tier A; Android parity is a separate Phase 1 decision (extend native module vs optional `BlurView`).

### Phase 1 decision — Android blur (2025-12-23)

Ship **tier B via the existing `MaterialPanel` / `MapHudBackdrop` API** on Android and improve visual parity with shared `mapHudSurface` tokens. **Defer** `expo-blur` and a new Android native blur view until product needs true backdrop sampling on mid-tier devices. Floating tab bar and HUD controls use the same path as iOS JS fallback so a future native upgrade is one implementation behind `MaterialPanel`.

## Phase checklist (implementation)

| Phase | Scope | Status |
| --- | --- | --- |
| **0** | Contract, primitive docs, capability matrix, sheet overlay CSS | Complete (four stacked PRs from #1337) |
<<<<<<< HEAD
| **1** | Token alignment, Android `MaterialPanel` strategy, Android tab bar `MapHudBackdrop` | Mostly complete (#1342 + HUD token sweep) |
| **2** | Tab bar parity (Android `PhoneTabBar`, web tabs) | Partial (Android bar uses HUD stack; web already glass) |
| **3** | Context-aware menus / `ChoicePicker` on paper | Partial (opaque paper pickers; training sport menu `overlay="map"` glass) |
<<<<<<< HEAD
| **4** | Immersive back / toolbar consistency | Partial (supported immersive routes; atlas sport menu HUD) |
=======
=======
| **1** | Token alignment, Android `MaterialPanel` strategy, Android tab bar `MapHudBackdrop` | Complete (stack through #1345; `IconButton` glass uses transparent shell) |
| **2** | Tab bar parity (Android `PhoneTabBar`, web tabs) | Complete for shipped scope (Android HUD bar; web `.phone-tabs`) |
| **3** | Context-aware menus / `ChoicePicker` on paper | Complete for audited screens (`glass={false}` on paper; `overlay="map"` for training menu) |
>>>>>>> 393f33db (fix(glass): HUD shell bugs from stack review)
| **4** | Immersive back / toolbar consistency | Partial (`competition-moment`, `MaterialBack` glass, `MaterialClose` HUD chrome) |
>>>>>>> a288c660 (refactor(glass): MaterialClose uses hud.chrome shell)
| **5** | Floating bars (crew invite, notifications, broadcast HUD) | Partial (notification opt-in floating HUD) |
| **6** | Sheet boundaries (overlay only; compete dock unchanged) | Partial (`FocusSheet` uses `c.overlay`; `GlassDismissButton` HUD chrome) |
| **7** | Pursuit / WebView embeds | No change needed — `/arena-scene` is canvas-only; map HUD stays in native `competition-field` / web `field-stage` shell |
| **8** | QA matrix and rollout notes | Partial (matrix below; rollout via stacked PR merge order) |

## QA matrix (manual / device)

Use after each phase lands. **Pass** = readable labels on busy field/map, no double scrim under native iOS controls, sheet body stays opaque.

| Surface | iOS (AnchoredChoice) | iOS fallback / Android | Web |
| --- | --- | --- | --- |
| Compete field HUD chips/rails | Tier A blur | Tier B tint + border | `focus-broadcast-*` / `--map-hud-*` |
| `IconButton` `glass` on replay | Native material in backdrop | Translucent pill | `.club-icon-button` |
| `PhoneTabBar` | Native tabs | `MapHudBackdrop` bar | `.phone-tabs` blur |
| `FocusSheet` open | `c.overlay` dim; paper body | Same | `.sheet-overlay` scrim only |
| `ChoicePicker` on leaderboards | `glass={false}` solid | Same | Solid combobox |
| Reduce Transparency / `prefers-reduced-transparency` | Opaque HUD fallback | Same | `--map-hud-blur: none` |

**Rollout:** Merge stack bottom-up (#1337 → … → latest). Restack children when a parent rebases. Tier A requires a current iOS binary; OTA cannot add `AnchoredChoice`.