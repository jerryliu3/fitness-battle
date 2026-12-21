import { useRef } from "react";
import { Platform, View } from "react-native";
import WebView from "react-native-webview";
import { allowsCrewVenueSceneRequest, crewVenueSceneUri } from "./crew-venue";

/** Hidden WebView: warms the crew arena scene before the Crew tab mounts CrewVenue. */
export function CrewVenuePrefetch() {
  const ready = useRef(false);
  if (Platform.OS === "web") return null;

  const uri = crewVenueSceneUri();

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }}
    >
      <WebView
        source={{ uri }}
        originWhitelist={[new URL(uri).origin]}
        javaScriptEnabled
        cacheEnabled={false}
        domStorageEnabled
        scrollEnabled={false}
        style={{ width: 1, height: 1 }}
        onShouldStartLoadWithRequest={({ url }) => allowsCrewVenueSceneRequest(url, uri)}
        onMessage={({ nativeEvent }) => {
          try {
            if (JSON.parse(nativeEvent.data)?.type === "crew-ready") ready.current = true;
          } catch {
            /* ignore */
          }
        }}
      />
    </View>
  );
}