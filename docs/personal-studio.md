# Personal Studio Home

The Expo Home tab now has a persistent, real-time studio above five synchronized panels. The existing Effort Score, athlete profile, streak, recovery cards, activity report, activity history, manual logging, Compete and Progress destinations still use their app components and data.

## Run locally

Use Node 22 and the repository’s locked pnpm dependencies.

```sh
cd /Users/jerryliu/.codex/worktrees/ec2e/fitness-battle
pnpm install --frozen-lockfile
pnpm --filter @fitness-battle/mobile exec expo start --web --localhost --port 8766
```

Open [Expo Home](http://localhost:8766/today). The guest flow may open its existing sign-up sheet. Choose **Keep browsing** to see the empty athlete state, or sign in with a configured local account for live integrations.

For a local iOS simulator with the repo’s existing Expo, Xcode, CocoaPods and Mapbox configuration, run from the same worktree:

```sh
pnpm --filter @fitness-battle/mobile exec expo run:ios
```

### Rendering QA preview

```sh
cd /Users/jerryliu/.codex/worktrees/ec2e/fitness-battle
python3 -m http.server 8094 --bind 127.0.0.1
```

Open [Studio rendering QA](http://localhost:8094/apps/mobile/studio-host/preview.html). The preview uses the same bundled renderer as Home. It offers wall and floor equipment, time scrubbing, presets, a one-minute day cycle, local time, optional motion, page color and forced compatibility. The diagnostics report which rendering path is active.

### Build the bundled scene

- [Renderer](../apps/mobile/studio-host/renderer.js) contains the geometry, materials, projection, lighting and shadows. It is derived from the user-supplied v15 handoff. The new equipment is procedural and includes no external models or textures.
- [Scene controller](../apps/mobile/studio-host/scene.js) handles render mode, local clock, lifecycle and fallback interpolation. [Scene styles](../apps/mobile/studio-host/scene.css) contain the single floor alpha ramp used by both paths.
- [Expo feature](../apps/mobile/src/features/studio/personal-studio.tsx) owns navigation between panels, accessibility and data. The renderer bridge receives only equipment, time and lifecycle values.

For a CSS or scene controller change:

```sh
node apps/mobile/scripts/build-studio.mjs
```

For a geometry, material, projection or lighting change, launch a local Chromium or Chrome instance in a separate profile, with WebGL2 available. This is the macOS command:

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless --user-data-dir=/tmp/personal-studio-chrome \
  --remote-debugging-address=127.0.0.1 --remote-debugging-port=9336 \
  --enable-unsafe-swiftshader --use-angle=swiftshader about:blank
```

Then regenerate the asset and anchor coordinates from the worktree root:

```sh
node apps/mobile/scripts/build-studio.mjs --render
```

The generator captures each of 16 equipment combinations at 13 times from the live renderer. It stores 480 × 600 WebP frames inside the bundled HTML, alongside the 800 × 1000 live render path. Start and end lighting frames blend across midnight. The normal build checks the renderer hash and frame coverage before reusing compatibility frames.

## Changes and decisions

- Preserved v13’s oak pattern and v15’s overscan projection. Both rendering paths fade the same projected oak geometry into the active page color.
- Kept the projected raised clock and updated its hands from local time. The scene lighting follows local time independently of the page theme.
- Refined the road bike’s wall mount, cockpit and wheels. Rebuilt the shoe collar as an opening with lining and updated placement. Running shoes stay on the floor. The new-athlete scene uses a yoga mat and wall art.
- Featured registered competition can supply wall equipment. Otherwise the wall follows a registered sport, the athlete’s preference, or recent training. The floor follows recent training, with a yoga mat when no sport equipment applies.
- Preserved the activity-removal Undo action through the app’s existing toast. Weekly volume counts completed eligible training and uses the athlete’s saved training calendar, while the daily dial and room clock use device-local time.

## Validation and remaining work

The mobile TypeScript check passed. The complete mobile Vitest suite passed all 547 tests, including six studio cases.

- **Browser baseline** — opened v11–v15 from the supplied archive in Chromium and inspected the v13 and v15 comparison captures, the rejected v14 transition and the Soft Contemporary reference.
- **Scene** — captured live and forced compatibility at 320, 390 and 430 px across day/night with both page colors, plus dawn, dusk and midnight. Captured the runner, strength, multi-sport and neutral/yoga configurations, the shoe and bike close-up, and the floor fade. In the captures, the floor seams continue into the fade and the raised clock shares the same position in both renderer modes. At 390 px wide its center is 123.8 px from the art top, compared with 140.4 px in the reproduced v13 browser baseline.
- **Reliability** — forced WebGL context loss switched to compatibility. All 208 frame entries were generated. Headless Chromium 151 with ANGLE/SwiftShader took 259–293 ms per frame (267 ms median, 7 captures). That includes the 800 × 1000 render, pixel readback, downsampling and WebP encoding. WebGL reported no errors during that capture benchmark. Phone GPU performance, power use and thermal behavior remain unmeasured.
- **Home** — the Expo web build rendered the five panels and the existing bottom navigation. Pagination, gold hotspot and visible heading agreed on all five pages. Tapping the clock returned to Daily Rhythm. Keyboard arrows, mouse drag and an emulated touch swipe changed panels in Chromium. The capture used the local empty-athlete state. Expo’s development logs included existing dependency and React web warnings.
- **Data** — the dial uses recorded route heart-rate timestamps where available and keeps other intervals neutral. Session averages are labeled as averages. The current model supplies daily sleep summaries and does not provide full-day heart-rate, timestamped sleep phases or a complete intraday Crew/achievement timeline. Activity detail remains the destination for its full report.
- **Fidelity** — the result still has a procedural appearance next to the supplied Soft Contemporary concept, especially the bedding and city façades. Compatibility WebP frames soften fine detail compared with live rendering.
- **Coverage** — CoreSimulator was inaccessible from this session. Native rendering, VoiceOver/TalkBack, authenticated tracker and competition flows, and mobile performance remain unverified. The separate Next.js Home was outside this Expo Home change.


[Rendered captures and original browser baseline crops](/Users/jerryliu/.codex/visualizations/2026/12/14/01a27389-2d1c-79b0-ab47-2a59a916cea4/studio)
