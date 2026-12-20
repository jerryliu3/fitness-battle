import { PORTRAIT_EXPORT_SIZE } from "@fitness-battle/shared";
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
  const html = `<canvas width="${PORTRAIT_EXPORT_SIZE}" height="${PORTRAIT_EXPORT_SIZE}"></canvas><script>
    const image = new Image(), canvas = document.querySelector("canvas");
    image.onload = () => {
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      window.ReactNativeWebView.postMessage(canvas.toDataURL("image/jpeg", 0.95));
    };
    image.onerror = () => window.ReactNativeWebView.postMessage("");
    image.src = "data:image/svg+xml,${encodeURIComponent(svg)}";
  </script>`;
  return <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}>
    <WebView source={{ html }} originWhitelist={["*"]} onError={() => onResult("")}
      onMessage={event => onResult(event.nativeEvent.data)} />
  </View>;
}
