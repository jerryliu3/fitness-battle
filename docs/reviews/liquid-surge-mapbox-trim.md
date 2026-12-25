# Liquid Surge map rendering

Hold-to-fuel derives the avatar, gold ribbon endpoint, wake and camera target from the same forward playback sample. The fueled athlete stays on the route centerline while rivals can move sideways during a pass.

- Mapbox keeps the route geometry static. A translucent layer draws the full course and a gold layer masks the portion the athlete has yet to earn. The gold stays filled after a full traversal, including on the return leg.
- The 160 m wake uses the original bloom, molten body and bright core from #1295. Only its short, tapered geometry changes during playback. It follows the travelled distance through a turnaround and clears when the player arrives or resets the replay.
- The hold-to-fuel camera receives center, bearing and pass zoom together. It follows the committed athlete position and smooths bearing changes. Pitch and user zoom remain under gesture control.

PRs #1320, #1331, #1390, #1395 and #1397 moved portions of this effect between React and the patched native replay clock. Native projection from geographic coordinates loses the along-route distance at crossings and turnarounds. Retaining its previous trim introduces history dependence after a reset. Hold-to-fuel no longer enables that clock or provides a native fuel track. The dependency patch remains in place for installed binary compatibility and ordinary Compete playback retains its native follow behavior.
