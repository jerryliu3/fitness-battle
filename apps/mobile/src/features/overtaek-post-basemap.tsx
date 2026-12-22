import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Mapbox, { Camera, CircleLayer, LineLayer, MapView, ShapeSource } from "@rnmapbox/maps";
import { raceCoursePosition, type RaceCourse } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";

Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);

export default function PostBasemap({ course, distance, dark }: { course: RaceCourse; distance: number; dark: boolean }) {
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const { bounds, route } = useMemo(() => {
    let west = 180, east = -180, south = 90, north = -90;
    for (const [lon, lat] of course.coordinates) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
    return {
      bounds: { ne: [east, north], sw: [west, south], paddingTop: 20, paddingBottom: 52, paddingLeft: 20, paddingRight: 20 },
      route: { type: "LineString" as const, coordinates: course.coordinates.map(([lon, lat]) => [lon, lat]) },
    };
  }, [course]);

  if (failed || bounds.ne[0]! - bounds.sw[0]! > 180) return null;
  return <View style={[StyleSheet.absoluteFill, { opacity: ready ? 1 : 0 }]}>
    <MapView style={{ flex: 1 }} styleURL={dark ? Mapbox.StyleURL.Dark : Mapbox.StyleURL.Light}
      attributionPosition={{ top: 6, left: 6 }} logoPosition={{ top: 6, right: 6 }}
      scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} scaleBarEnabled={false}
      onDidFinishRenderingMapFully={() => setReady(true)}
      onMapLoadingError={event => { if (!ready || event?.type === "style") setFailed(true); }}>
      <Camera defaultSettings={{ bounds }} />
      <ShapeSource id="post-course-route" shape={route}>
        <LineLayer id="post-course-line" style={{ lineColor: dark ? "#9bd2e3" : "#276780", lineWidth: 3, lineJoin: "round", lineCap: "round" }} />
      </ShapeSource>
      {distance > 0 && <ShapeSource id="post-course-progress"
        shape={{ type: "Point", coordinates: [...raceCoursePosition(course, distance).coordinate] }}>
        <CircleLayer id="post-course-progress-dot" style={{ circleRadius: 5, circleColor: "#ffc44c", circleStrokeColor: "#faf5e6", circleStrokeWidth: 2 }} />
      </ShapeSource>}
    </MapView>
  </View>;
}
