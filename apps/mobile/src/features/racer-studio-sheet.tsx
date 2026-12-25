import { useRef } from "react";
import { Modal, View } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";
import { parseAvatarRecipe, type AvatarRecipe } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";

export interface RacerStudioSheetProps {
  visible: boolean;
  initialRecipe?: AvatarRecipe | null;
  onClose: () => void;
  onSave: (payload: {
    recipe: AvatarRecipe;
    headshotJpegBase64: string;
    glbBase64?: string;
    glbFramesBase64?: string[];
  }) => void;
}

/**
 * Embedded 3D racer customizer reusing `/arena-scene?scene=avatar`.
 * Works with zero new native modules and captures a 2D JPEG headshot alongside the recipe.
 */
export function RacerStudioSheet({
  visible,
  initialRecipe,
  onClose,
  onSave,
}: RacerStudioSheetProps) {
  const ref = useRef<WebView<object>>(null);
  const uri = `${mobileEnv.apiUrl.replace(/\/$/, "")}/arena-scene?scene=avatar`;
  let origin = "";
  try {
    origin = new URL(uri).origin;
  } catch {
    origin = "";
  }

  function sendInit() {
    const payload = { type: "avatar-init", recipe: initialRecipe ?? null };
    ref.current?.injectJavaScript(
      `window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify(payload)}}));true;`,
    );
  }

  function handleMessage(event: WebViewMessageEvent) {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === "avatar-ready") {
        sendInit();
      } else if (msg.type === "avatar-save") {
        const recipe = parseAvatarRecipe(msg.recipe);
        if (recipe && typeof msg.headshotJpegBase64 === "string" && msg.headshotJpegBase64.length > 0) {
          const frames =
            Array.isArray(msg.glbFramesBase64) &&
            msg.glbFramesBase64.every((x: unknown) => typeof x === "string" && x.length > 0)
              ? (msg.glbFramesBase64 as string[])
              : undefined;
          onSave({
            recipe,
            headshotJpegBase64: msg.headshotJpegBase64,
            glbBase64: typeof msg.glbBase64 === "string" ? msg.glbBase64 : frames?.[1] ?? frames?.[0],
            glbFramesBase64: frames,
          });
        }
        onClose();
      } else if (msg.type === "avatar-cancel" || msg.type === "avatar-unavailable") {
        onClose();
      }
    } catch {
      /* ignore malformed bridge messages */
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: "#eef1ec" }}>
        <WebView
          ref={ref}
          source={{ uri }}
          originWhitelist={[origin]}
          javaScriptEnabled
          onShouldStartLoadWithRequest={(r: { url: string }) =>
            r.url === "about:blank" || r.url.startsWith(`${origin}/arena-scene`)
          }
          onMessage={handleMessage}
          onError={onClose}
          style={{ flex: 1, backgroundColor: "#eef1ec" }}
        />
      </View>
    </Modal>
  );
}
