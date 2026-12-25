# Liquid Surge presentation comparison

The first native comparison puts the main athlete portrait, gold ribbon, and camera in Mapbox. It deliberately leaves the wake out of the native comparison. Existing binaries retain the segmented effect. This is a staging branch for device comparison before restoring the wake to the new renderer.

- TypeScript builds one distance/zoom curve. Native receives the static route, the curve, and small play, pause, speed and seek controls. The JavaScript fallback samples that same curve.
- The existing CADisplayLink and Choreographer advance elapsed time on the UI thread. They sample route metres once, then update the Mapbox location-indicator sprite, the line trim, and the camera from that result. No per-frame route or portrait geometry crosses the React bridge.
- Mapbox captures the existing circular avatar as a sprite and refreshes it when the picture loads. Progress reports come back to React at a lower cadence for the overlays and pass presentation. Rival portraits still use the existing marker path.
- Seek epochs reset the cursor on Skip and Replay. The camera retains pitch and defers to map gestures. Compete keeps its existing replay clock and map markers.

Compare consecutive device frames on a straightaway, through a turn, and after Replay. Only restore the bloom, body, and core to the new renderer once the base comparison shows continuous, aligned motion on both platforms. Add the wake to this path and compare again before release.
