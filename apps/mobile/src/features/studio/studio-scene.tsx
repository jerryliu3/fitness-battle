import { Asset } from "expo-asset";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import WebView from "react-native-webview";
import { isStudioFrame, type StudioSceneProps } from "./studio-frame";

export function StudioScene({ visual, onFrame }: StudioSceneProps) {
  const [uri, setUri] = useState<string>();
  const ref = useRef<WebView<object>>(null);
  const script = `window.setStudio?.(${JSON.stringify(visual)});true;`;
  useEffect(() => {
    let active = true;
    Asset.fromModule(require("../../../assets/studio/scene.html")).downloadAsync()
      .then(asset => { if (active) setUri(asset.localUri ?? asset.uri); })
      .catch(error => console.warn("Could not load the Personal Studio asset", error));
    return () => { active = false; };
  }, []);
  useEffect(() => {
    ref.current?.injectJavaScript(script);
  }, [script]);
  const source = useMemo(() => uri ? { uri: uri + "#native" } : null, [uri]);
  if (!source) return null;

  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <WebView<object>
        ref={ref}
        accessible={false}
        accessibilityElementsHidden
        source={source}
        style={styles.transparent}
        containerStyle={styles.transparent}
        onMessage={event => {
          if (event.nativeEvent.url.split("#")[0] !== uri) return;
          try {
            const frame: unknown = JSON.parse(event.nativeEvent.data);
            if (isStudioFrame(frame)) onFrame(frame);
          } catch {
            // A malformed host event must not affect the surrounding Home screen.
          }
        }}
        onLoad={() => ref.current?.injectJavaScript(script)}
        originWhitelist={["file://*", "http://localhost:*", "http://127.0.0.1:*"]}
        onShouldStartLoadWithRequest={request => request.url.split("#")[0] === uri || request.url === "about:blank"}
        scrollEnabled={false}
        bounces={false}
        setSupportMultipleWindows={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({ transparent: { backgroundColor: "transparent" } });
