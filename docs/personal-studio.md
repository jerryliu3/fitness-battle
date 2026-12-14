# Personal Studio Home v24

The Expo Home tab renders the approved v24 studio above the same five-panel deck. v24 keeps the v22 room, materials, camera, and panels, and adds sticky-stage gentle parallax, a 49% resting pager anchor, scene-to-deck pagination handoff, and joined top chrome. It keeps the existing Effort Score, streak, profile, health cards, activity reports, competition reads and destinations. Daily Rhythm loads first, with the room in its wide overview.

## Run locally

Use Node 22 and the repository’s locked pnpm dependencies.

```sh
cd /Users/jerryliu/.codex/worktrees/ec2e/fitness-battle
pnpm install --frozen-lockfile
pnpm --filter @fitness-battle/mobile exec expo start --web --localhost --port 8766
```

Open [Expo Home](http://localhost:8766/today). The guest flow may show its existing sign-up sheet. Choose **Keep browsing** to inspect the empty state, or use the configured local account for live data.

For a local iOS simulator, use the repo’s Expo, Xcode, CocoaPods and Mapbox configuration:

```sh
cd /Users/jerryliu/.codex/worktrees/ec2e/fitness-battle
pnpm --filter @fitness-battle/mobile exec expo run:ios
```

The validated simulator build used the embedded JS bundle, the local API at `127.0.0.1:3000`, and OTA updates disabled in the generated local iOS project.

### Rendering QA preview

```sh
cd /Users/jerryliu/.codex/worktrees/ec2e/fitness-battle
python3 -m http.server 8094 --bind 127.0.0.1
```

Open [Studio rendering QA](http://localhost:8094/apps/mobile/studio-host/preview.html). It uses the same bundled renderer as Home. Its QA-only controls select equipment, wide or focused framing, time, theme backdrop, motion and forced compatibility. The diagnostics identify live WebGL2 or the overscan preview. The native renderer bridge exchanges only visual settings, projected anchors and a floor color.

### Build the bundled room

After changing the controller or styling, run `node apps/mobile/scripts/build-studio.mjs`. A renderer change requires newly rendered overscan frames:

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless --user-data-dir=/tmp/personal-studio-chrome \
  --remote-debugging-address=127.0.0.1 --remote-debugging-port=9336 \
  --enable-unsafe-swiftshader --use-angle=swiftshader about:blank
```

In the worktree root, run `node apps/mobile/scripts/build-studio.mjs --render`. The builder renders 103 images at 864 × 768, including the archived v22 sample schedule and the extra equipment combinations admitted by the app’s real profile rules. The normal build checks renderer identity and frame coverage before reusing frames. Existing bike, shoe and other equipment geometry is retained, so the bundle uses newly rendered assets.

## v15 to v22 mapping

| Change | Implementation |
| --- | --- |
| Approved floor | [Renderer](../apps/mobile/studio-host/renderer.js) uses the exact v22 wood shader and `#E0C9A7` floor albedo, with 34 cm planks and the existing physical floor geometry. |
| Extended room and focus | The renderer preserves the upper reference projection in an 800 × 1280 frame. Focus uses fixed pitch, 0.82-unit clock or 1.95-unit object dolly, yaw toward the anchor, and a 650 ms interruptible transition. The [host controller](../apps/mobile/studio-host/scene.js) uses corresponding 1.17× and 1.42× crops for the compatibility frames. |
| Background takeover | The host applies the scene-only quintic dissolve from 65% to 100%. [Studio backdrop](../apps/mobile/src/features/studio/studio-backdrop.tsx) blends sampled floor color into the current app canvas and withdraws the tint as the deck’s canvas backing becomes opaque. |
| Deck | [Personal Studio](../apps/mobile/src/features/studio/personal-studio.tsx) renders a 160%-width room cropped to a 148%-width hero, pinned with `stickyHeaderIndices`, and overlaps via layout so resting pagination centers near 49% of the viewport. Gentle parallax moves the scene at 12% of scroll (38 px cap). Scene-anchored dots hand off to the deck pager; [studio-scroll.ts](../apps/mobile/src/features/studio/studio-scroll.ts) holds the reference math. [Studio top chrome](../apps/mobile/src/features/studio/studio-chrome.tsx) keeps the profile header fixed while it joins the rising deck. |
| Markers and clock | [Studio Hero](../apps/mobile/src/features/studio/studio-hero.tsx) gives the projected anchors native hit targets and selected semantics. The clock uses local hands and the v22 world point. Markers are translucent with contrast adaptation. Web adds the reference backdrop blur. |
| Window motion | [Ambient events](../apps/mobile/studio-host/ambient.js) retain the approved clipped bird, cloud, reflection, aircraft, haze and window-light keyframes. Starts use 5.7–9.4 second spacing. The events and camera respect Reduce Motion. Rendering pauses when the scene is inactive, out of view or backgrounded. |

## Validation

The [v22 screenshot and recording folder](/Users/jerryliu/.codex/visualizations/2026/12/14/01a27389-2d1c-79b0-ab47-2a59a916cea4/studio-v22) includes current renderer captures and the archived v15/v22 browser baselines.

- iPhone 17 Pro simulator, iOS 26.5. Verified the existing account, native Home, all panel selections, the existing activity report route and return, vertical scroll takeover, and Reduce Motion. The native recording shows the room as selections change and the deck moves into place.
- The v22 room still uses procedural geometry. Compatibility is a 2D crop and has no 3D parallax. Native markers use translucent fills, borders and shadows.
- Physical-device GPU timing, battery and thermal results are unmeasured. The running simulator and browser do not substitute for those acceptance checks. Some lighting and athlete combinations use controlled renderer inputs, with real data remaining the source of production panel content.


At the 390 px reference viewport the integrated hero measured 624 px and the deck overlapped it by 117 px. The browser scroll check measured 160 px at the intermediate position, 507 px at the end of a short panel, and 0 px on return. The same light-theme foreground CSS values were observed with day and night lighting.

| World anchor | Wide x | Live focus x | Compatibility focus x |
| --- | ---: | ---: | ---: |
| Clock | 42.18% | 50.00% | 50.00% |
| Feature wall | 23.19% | 50.00% | 50.00% |
| Bed | 87.72% | 50.00% | 50.00% |
| Floor gear | 15.40% | 50.00% | 50.00% |
| Window | 77.56% | 50.00% | 50.00% |

Coordinates are the rendered projection points at 390 px width. The matching captures show that the room geometry follows the pins. Native camera control also kept the room wide while selecting Competition with Reduce Motion enabled.

The integrated web layout was also measured at 320, 350, 430 and 768 px. At 768 px the studio uses the app’s 520 px content cap. The native accessibility tree exposed the five labeled controls and their selected state. Full VoiceOver and TalkBack sessions remain unverified.

The host scheduled six observed ambient events at 5.70–9.40 second start intervals. A forced context loss switched to compatibility and restoration returned to live. The browser harness captured an accelerated day cycle from actual rendered frames. Under concurrent local builds, software Chromium took 3.57–5.42 seconds end to end to render and capture a JPEG over CDP. That includes software rasterization, IPC and the screenshot, and is separate from native frame timing.

Mobile TypeScript and the 553-test mobile suite passed, including six projection regressions and six profile/gear cases.
