import { useCallback, useEffect, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { usePathname } from "expo-router";
import {
  chooseUpdatePrompt,
  markOtaPromptShown,
  markStorePromptShown,
  openStoreUpdate,
  otaPromptThrottled,
  probeStoreUpdateOffer,
  reloadForOtaUpdate,
  stageOtaUpdateForPrompt,
  type StoreUpdateOffer,
} from "../lib/expo-ota";
import { useOnboardingRequired } from "../session/use-account-phase";
import { useBootOpened } from "./boot-readiness";
import { FocusButton, FocusSheet, useFocusStyles } from "./focus";
import { useImmersiveExperienceBlocking } from "./immersive-experience";
import { MaterialPanel } from "./material-panel";
import { useThemeColors } from "../theme";
import { AppText } from "./section";

type PromptKind = "ota" | "store";

function launchScreen(path: string): boolean {
  return (
    path === "/" ||
    path === "/welcome" ||
    path === "/onboarding" ||
    path.startsWith("/auth")
  );
}

/** One optional update sheet per launch: store (when enabled) or OTA, never both. */
export function AppUpdatePrompts() {
  const path = usePathname();
  const bootOpened = useBootOpened();
  const { pending, required } = useOnboardingRequired();
  const immersive = useImmersiveExperienceBlocking();
  const c = useThemeColors();
  const f = useFocusStyles();
  const [queuedKind, setQueuedKind] = useState<PromptKind | null>(null);
  const [activeKind, setActiveKind] = useState<PromptKind | null>(null);
  const [storeOffer, setStoreOffer] = useState<StoreUpdateOffer | null>(null);
  const [open, setOpen] = useState(false);
  const [presented, setPresented] = useState(false);

  useEffect(() => {
    let alive = true;
    const now = Date.now();
    void (async () => {
      const [throttled, staged, store] = await Promise.all([
        otaPromptThrottled(now),
        stageOtaUpdateForPrompt(),
        probeStoreUpdateOffer(now),
      ]);
      if (!alive) return;
      const otaReady = staged && !throttled;
      const kind = chooseUpdatePrompt(otaReady, store);
      if (kind === "store" && store) setStoreOffer(store);
      setQueuedKind(kind);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const canPresent =
    bootOpened &&
    !pending &&
    !required &&
    !launchScreen(path) &&
    !immersive &&
    !presented &&
    queuedKind !== null;

  useEffect(() => {
    if (!canPresent || !queuedKind) return;
    setActiveKind(queuedKind);
    setOpen(true);
  }, [canPresent, queuedKind]);

  const dismiss = useCallback(
    (action: "ota-restart" | "ota-later" | "store-open" | "store-later") => {
      setOpen(false);
      setPresented(true);
      setQueuedKind(null);
      const now = Date.now();
      if (action === "ota-restart" || action === "ota-later") {
        void markOtaPromptShown(now);
        if (action === "ota-restart") void reloadForOtaUpdate();
        return;
      }
      if (storeOffer) void markStorePromptShown(storeOffer.latestVersion, now);
      if (action === "store-open" && storeOffer) openStoreUpdate(storeOffer.storeUrl);
      setStoreOffer(null);
    },
    [storeOffer],
  );

  const isOta = activeKind === "ota";
  const storeBody = storeOffer
    ? storeOffer.releaseNotes
      ? `Version ${storeOffer.latestVersion} is on ${storeOffer.storeName}.\n\n${storeOffer.releaseNotes}`
      : `Version ${storeOffer.latestVersion} is on ${storeOffer.storeName}. Install it for the latest native build.`
    : "";

  return (
    <>
      <Modal
        visible={open && isOta}
        transparent
        animationType="fade"
        onRequestClose={() => dismiss("ota-later")}
      >
        <View
          style={{ flex: 1, backgroundColor: c.overlay, justifyContent: "center", padding: 28 }}
          accessibilityViewIsModal
        >
          <View style={[f.card, { backgroundColor: "transparent", overflow: "hidden", gap: 10, maxWidth: 360, width: "100%", alignSelf: "center" }]}>
            <MaterialPanel style={StyleSheet.absoluteFill} fallbackColor={c.card} />
            <AppText accessibilityRole="header" role="heading">
              A new version of Overtaek is ready
            </AppText>
            <AppText role="body" secondary>
              Restart to apply it now
            </AppText>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
              <View style={{ flex: 1 }}>
                <FocusButton secondary label="Not now" onPress={() => dismiss("ota-later")} />
              </View>
              <View style={{ flex: 1 }}>
                <FocusButton label="Restart" onPress={() => dismiss("ota-restart")} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
      <FocusSheet
        open={open && !isOta}
        title="Store update"
        body={storeBody}
        onClose={() => dismiss("store-later")}
        fastOpen
        hideTitle={false}
      >
        <View style={{ gap: 10, marginTop: 8 }}>
          <FocusButton
            label={`Update in ${storeOffer?.storeName ?? "store"}`}
            onPress={() => dismiss("store-open")}
          />
          <FocusButton secondary label="Not now" onPress={() => dismiss("store-later")} />
        </View>
      </FocusSheet>
    </>
  );
}