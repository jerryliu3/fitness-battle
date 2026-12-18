import { useEffect } from "react";
import { View } from "react-native";
import WebView from "react-native-webview";

export type ExportProps = { svg: string; onResult: (url: string) => void };

// react-native-svg snapshots are PNG. Use the bundled browser canvas only on
// confirmation so native uploads and guest drafts keep their JPEG contract.
export function PortraitExport({ svg, onResult }: ExportProps) {
  useEffect(() => {
    const timer = setTimeout(() => onResult(""), 10000);
    return () => clearTimeout(timer);
  }, [onResult]);
  const html = `<canvas width="512" height="512"></canvas><script>
    const image = new Image(), canvas = document.querySelector("canvas");
    image.onload = () => {
      canvas.getContext("2d").drawImage(image, 0, 0);
      window.ReactNativeWebView.postMessage(canvas.toDataURL("image/jpeg", 0.94));
    };
    image.onerror = () => window.ReactNativeWebView.postMessage("");
    image.src = "data:image/svg+xml,${encodeURIComponent(svg)}";
  </script>`;
  return <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}>
    <WebView source={{ html }} originWhitelist={["*"]} onError={() => onResult("")}
      onMessage={event => onResult(event.nativeEvent.data)} />
  </View>;
}
