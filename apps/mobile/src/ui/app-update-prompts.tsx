import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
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
import { useOnboardingRequired } from "../lib/onboarding-navigation";
import { useBootOpened } from "./boot-readiness";
import { FocusButton, FocusSheet } from "./focus";
import { useImmersiveExperienceBlocking } from "./immersive-experience";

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
    <FocusSheet
      open={open}
      title={isOta ? "Update ready" : "Store update"}
      body={
        isOta
          ? "A new version of Overtaek is ready. Restart to apply it now."
          : storeBody
      }
      onClose={() => dismiss(isOta ? "ota-later" : "store-later")}
      fastOpen
      hideTitle={false}
    >
      <View style={{ gap: 10, marginTop: 8 }}>
        {isOta ? (
          <>
            <FocusButton label="Restart now" onPress={() => dismiss("ota-restart")} />
            <FocusButton secondary label="Not now" onPress={() => dismiss("ota-later")} />
          </>
        ) : (
          <>
            <FocusButton
              label={`Update in ${storeOffer?.storeName ?? "store"}`}
              onPress={() => dismiss("store-open")}
            />
            <FocusButton secondary label="Not now" onPress={() => dismiss("store-later")} />
          </>
        )}
      </View>
    </FocusSheet>
  );
}