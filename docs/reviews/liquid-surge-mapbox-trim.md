# Liquid Surge map rendering

Hold-to-fuel sends one timestamped frame to the Mapbox display loop. The same sample places the athletes, follows the fueled athlete with the camera, trims the gold ribbon, and paints the wake. Ordinary Compete playback uses its existing native path.

## Ownership

- React owns the replay plan, speed, hold controls, and UI. It sends the course once and a compact array per playback sample. The packet in `course-map.tsx` contains travelled metres, power, zoom boost, bearing, padding, flow phase, pulse, sample time, session epoch, then longitude/latitude by portrait slot.
- CADisplayLink and Choreographer interpolate the same packet with a short buffer. Native samples the fueled athlete on the known course segment in Web Mercator. On Replay or Skip, the epoch discards buffered frames. The camera never feeds a geographic position back into the distance calculation.
- The route source stays static. Four native gradients approximate the original bloom, tapered molten body, crest, and animated core using paint updates. The wake is confined to the latest 160 m of travel, including across turns. The earned gold stays filled after a full traversal.
- The camera leaves pitch and gesture zoom to the user. A pan releases follow, while a pinch only interrupts the current zoom beat. The same native sample positions pass effects on their athlete.
- The native capability flag selects this path. Older binaries keep the restored segmented wake. The native nearest-point trim and its capability flags have been removed. Earlier bundles use their existing JavaScript fallback on the updated binary.

## Device acceptance

Compare with the recording and the #1295 wake at the same route, pitch, and speed. Inspect consecutive frames through a straightaway, a bend, the pass zoom, and a second run after Replay. Also check pinch, tilt, pan, Skip, release/resume, and a return leg. Frame cadence and alignment are separate checks. Device profiling should confirm the paint path avoids per-frame geometry work and that style updates still fit within the frame budget.
