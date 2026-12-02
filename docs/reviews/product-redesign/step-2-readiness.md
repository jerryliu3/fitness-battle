# Step 2 reconciliation and readiness

November 28, 2026. Step 2 means Phases A–C in the original roadmap. This record is the closure checklist, not a declaration that the whole redesign has shipped. The [project brief](project-brief.md) controls scope. Later owner decisions supersede earlier brainstorming.

## Reconciled scope

Precision is selected. The complete alternate-theme library and automatic theme variation are no longer required. Selective dimensional buttons remain. Current Compete is retained; its rejection closes the replacement proposal rather than creating an obligation to produce more alternatives. Observatory and Replay have no approved structural redesign; common materials can be adopted, with focused task exploration before any structural replacement. No invented energy/recovery model, social feed or commitment system enters this delivery.

## A and B evidence

| Requirement | Evidence | Status |
| --- | --- | --- |
| Pinned reference code and screenshot analysis | Initial analysis plus source archive at the pinned PR commit | Complete |
| Original concepts in paired appearances | Runnable seven-direction lab; prior browser review of all seven and Halo/Baseline controls | Complete for browser reference study |
| Product/code and data-flow audit | README architecture findings, explicit GPS/sensor coupling correction | Complete for source inventory |
| Reference-to-product coverage | Ledger updated to distinguish adoption, supersession, rejection and later integration | Complete |
| Full-screen compositions and representative states | Eight-screen studio, source/adaptation atmosphere, both materials, paired layouts and sparse/error modes | Complete as browser study |
| Owner direction per surface | Consolidated owner decisions, including preserve-current outcomes | Complete for composition direction |
| Current native/device baseline capture | DeviceHub visual review of installed iPhone 17 Pro Home and existing Components on Nov 28; current bundle is older than this foundation | Baseline observed; new foundation review remains open |
| Typography direction | Faithful Instrument Sans text / Barlow numbers provisionally accepted; reimagined Spline Mono rejected; studio labels corrected | Direction settled; product tuning belongs to Step 3 |

## C foundation

| Requirement | Implementation | Status |
| --- | --- | --- |
| Shared recipe ownership | precision-material shared module; color-mode variants and shared range/day geometry | Implemented |
| Native canvas/surface | PrecisionCanvas and PrecisionSurface in existing native gallery | Verified on current-worktree iPhone 17 Pro bundle in Light/Dark; invalid SVG stops fixed |
| Native chart primitives | PersonalRangeGauge and DayInstrument; nullable baseline and missing-reading behavior | Rendered in current bundle; large-text readout reflow and narrow sizing added |
| Physical button press | Fixed base plus translating face; native/web equivalents; disabled state | Native activation/disabled behavior verified; fixed-base implementation reviewed; hardware haptic check remains |
| Web parity for selected primitives | precision-foundation components and existing design gallery | Verified Dec 1: desktop, 320/390/430, light/dark, keyboard and missing-data cases; 200% zoom remains open |
| Existing controls and motion | Retain existing choice/sheet/chart inspection/tween/haptic layer; apply to new feature bindings in Step 3 | Reuse selected; no framework replacement |
| Theme/mode persistence | Retain existing System/Light/Dark providers; no new theme preference introduced | No migration needed for narrowed scope |
| Global styling exceptions | Observatory local palette and metadata ownership remain known integration targets | Step 3 prerequisite for affected surface, not silently fixed |
| Calculation and accessibility validation | Focused domain/geometry tests; gallery cases for missing baseline, missing current, disabled and active buttons | Validation results appended below |

## Scope boundary for Step 3

Step 3 binds these primitives to actual Home/Crew feature data, preserves selected existing modules, builds independent sensor detail and zone support, and then completes appropriate cross-platform integration. It does not need a hypothetical second theme or rejected Compete design. It does need validated native materials, the provisional faithful typography direction, and correct data contracts for each feature slice.

## Environment and review

Worktree dependencies were installed with the frozen pnpm lockfile. December 1 follow-up found port 8081 occupied by Metro from the main checkout, not this worktree. That stale server was stopped and this worktree's Metro started. Launching the installed app with `-RCT_jsLocation localhost:8081` requested and built this worktree's iOS bundle. A fresh native build was not required for this foundation review. DeviceHub was restarted to clear a stale menu; its simulator was reopened. The native gallery now renders the new foundation. Earlier statements that a fresh build and missing Mapbox credentials blocked all native review are superseded.
The installed Next package does not contain the mandated dist/docs directory. Before web changes, Next 15's official Server and Client Components guide was read; the gallery's interactive foundation is a client component and its access gate remains intact.

Use `/components` in the installed native development build, and `/design/components` in the authenticated local web app. Root working directory is `/Users/jerryliu/.codex/worktrees/9959/fitness-battle`. Commands: `pnpm --filter @fitness-battle/mobile dev --port 8081` and `pnpm --filter @fitness-battle/web exec next dev --port 3006`. Keep Metro attached to this worktree. Do not change account or design access rules just to make review easier.

## Verification results and exact remaining gates

Seven focused shared tests passed. Mobile and web typechecks and the UI contract check passed. A correctness/simplification review centralized geometry and removed duplicated web recipe colors. No scoring, source estimation, authentication or SQL changes were made.

Runtime checks still tracked:

- Actual 200% browser/text enlargement remains unverified: in-app browser zoom shortcuts did not change viewport width or devicePixelRatio. Phone-width reflow passed; it is not recorded as an actual zoom test.
- Native physical haptics, narrow-device rendering and enlarged chart-readout visual inspection remain part of product integration acceptance. Current native standard-width rendering, both appearances, button activation/disabled behavior and maximum-text control reflow have now been exercised.

These are concrete runtime evidence gaps, not unresolved redesign scope. Do not relabel them as completed or start broad product integration while reporting Step 2 as closed. Once they pass, Step 3 begins with the native Home slice (day instrument, weekly card, curved personal-range cards, preserved Latest Activity), web parity, then additive Crew (existing goal plus fixed-total contribution focus and weekly member map). Each slice owns truthful data contracts and its state/interaction checks; telemetry gates the later Activity/Health Lab additions.

## Authenticated web review — December 1, 2026

The owner signed in and returned browser control. The actual `/design/components` gallery rendered successfully. Desktop and 320/390/430 CSS-pixel widths were reviewed; document width matched viewport width at each phone size. Light and dark appearances rendered, and System was restored afterward. Mouse click, Enter and Space each produced exactly one counter increment (0 → 1 → 2 → 3). Tab from the active button skipped the disabled action and focused the next link. Missing-current Sleep retained its reference band with no marker; missing-baseline HRV retained its reading with no reference band or marker. Accessible summaries distinguished these cases. Browser error log was empty. Temporary viewport overrides were reset.

The enlarged-text check is not claimed: keyboard zoom attempts did not visibly enlarge the in-app browser. Native prerequisites were rechecked December 1; this worktree still lacks its mobile environment file, native project and Mapbox download credentials. No new native build or native acceptance is claimed. The earlier sign-in prerequisite is now resolved.

## Native follow-up — December 1, 2026

Current-worktree Metro bundled iOS successfully after the explicit bundle-location launch. DeviceHub showed Precision materials, the day instrument and personal-range gauges in both appearances. Native SVG warned that string stops `.5` and `.7` were invalid; these now use numeric offsets. The day instrument now fits its container instead of forcing a 260-point width. Native gallery safe-area layout now keeps its section heading below the transparent navigation bar.

The active button incremented the receipt once; tapping the disabled button left the receipt unchanged. At maximum simulator Text Size (slider 11, starting at 3), the button label wrapped and its container grew. Appearance segments originally truncated all three labels, so they now become stacked existing FocusButtons above font scale 1.5; all labels rendered fully in the follow-up screenshot. Gauge/day readouts also move out of their fixed chart overlay at large text sizes. The latter chart-readout layout still needs direct scrolled visual inspection. Text Size was restored to 3 and app appearance to its initial Light preference. No hardware haptic result is claimed.

Current native review commands from the repository root:

```sh
pnpm --filter @fitness-battle/mobile dev --port 8081
xcrun simctl launch --terminate-running-process booted com.overtaek.app -RCT_jsLocation localhost:8081
xcrun simctl openurl booted 'overtaek://components'
```

Use the installed development app; native module changes would still require the established native build environment. The existing course-preview-ready React render warning was observed before gallery navigation and remains outside this foundation change.
