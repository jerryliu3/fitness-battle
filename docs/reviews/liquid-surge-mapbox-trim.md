# Liquid Surge native presentation clock

The overtake replay drives the camera, earned gold ribbon, tapered Liquid Surge wake, molten ground cushion, and upright athlete portrait from one native display clock (`CADisplayLink` on iOS, `Choreographer` on Android). Existing binaries without the native patch fall back to the JS segmented renderer.

- TypeScript builds one distance/zoom curve and pass-crossing list (`fuelPlan = [route, timeline, passes]`). Native receives that static plan plus compact play, pause, speed, flat, and seek-epoch controls (`fuelControl`).
- Each native frame advances elapsed time and surge power (650ms ramp-in, 380ms settle-out, arrival roll-off, overtake swell), updates the camera, trims the static gold ribbon (`line-trim-offset`), updates the 24-segment tapered bloom/body/core wake directly inside Mapbox, and positions the upright portrait + radial molten cushion synchronously via `point(for:)` / `pixelForCoordinate(...)` with pitch-aware anchoring and lateral pass offset.
- Positioning the portrait synchronously right after `setCamera` avoids the 1–2 frame async `GeoJSONSource` worker lag and symbol pixel-snapping that caused visible card jitter at 75° pitch.
- Seek epochs reset the clock and surge state cleanly on Skip and Replay. Progress reports return to React at ~80ms cadence for HUD chrome, haptics, and pass effects. Compete keeps its existing replay clock and map markers.
