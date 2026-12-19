import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { Linking, Platform } from "react-native";
import { mobileEnv } from "./env";
import { fetchWithTimeout } from "./fetch-with-timeout";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const OTA_PROMPT_KEY = "fb-ota-prompt-at:v1";
const STORE_PROMPT_KEY = "fb-store-version-prompt:v1";
const DEFAULT_IOS_STORE_URL = "itms-apps://apps.apple.com/app/id6822939070";
const DEFAULT_ANDROID_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.overtaek.app";

export type StoreUpdateOffer = {
  latestVersion: string;
  storeUrl: string;
  storeName: "App Store" | "Google Play";
  releaseNotes: string;
};

/** At most one in-app update prompt: native store beats OTA when both apply. */
export function chooseUpdatePrompt(
  otaReady: boolean,
  storeOffer: StoreUpdateOffer | null,
): "ota" | "store" | null {
  if (storeOffer) return "store";
  if (otaReady) return "ota";
  return null;
}

export function isNewerVersion(latest: string, current: string): boolean {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, "")
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(latest);
  const b = parse(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv;
  }
  return false;
}

export async function otaPromptThrottled(now = Date.now()): Promise<boolean> {
  const lastRaw = await AsyncStorage.getItem(OTA_PROMPT_KEY).catch(() => null);
  const lastAt = lastRaw ? Number(lastRaw) : 0;
  return Number.isFinite(lastAt) && lastAt > 0 && now - lastAt < SEVEN_DAYS_MS;
}

export async function markOtaPromptShown(now = Date.now()): Promise<void> {
  await AsyncStorage.setItem(OTA_PROMPT_KEY, String(now)).catch(() => {});
}

/** Download an Expo update bundle when available. */
export async function stageOtaUpdateForPrompt(): Promise<boolean> {
  if (__DEV__ || !Updates.isEnabled) return false;
  try {
    const result = await Updates.checkForUpdateAsync();
    if (!result.isAvailable) return false;
    const fetched = await Updates.fetchUpdateAsync();
    return fetched?.isNew !== false;
  } catch (error) {
    console.warn(
      "Overtaek OTA: update check failed",
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

export async function reloadForOtaUpdate(): Promise<void> {
  if (__DEV__ || !Updates.isEnabled) return;
  await Updates.reloadAsync();
}

export async function probeStoreUpdateOffer(
  now = Date.now(),
): Promise<StoreUpdateOffer | null> {
  if (__DEV__ || Platform.OS === "web") return null;
  const currentVersion = Constants.expoConfig?.version;
  if (!currentVersion || !mobileEnv.apiUrl) return null;
  try {
    const res = await fetchWithTimeout(`${mobileEnv.apiUrl}/api/app-version`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      latestVersion?: unknown;
      promptStoreUpdate?: unknown;
      releaseNotes?: unknown;
      iosStoreUrl?: unknown;
      androidStoreUrl?: unknown;
    };
    if (data.promptStoreUpdate !== true) return null;
    if (typeof data.latestVersion !== "string") return null;
    if (!isNewerVersion(data.latestVersion, currentVersion)) return null;

    const raw = await AsyncStorage.getItem(STORE_PROMPT_KEY).catch(() => null);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { version?: string; at?: number };
        if (
          parsed.version === data.latestVersion &&
          typeof parsed.at === "number" &&
          now - parsed.at < SEVEN_DAYS_MS
        ) {
          return null;
        }
      } catch {
        // Ignore malformed cache.
      }
    }

    const listing = storeListingForPlatform(Platform.OS, {
      iosStoreUrl: data.iosStoreUrl,
      androidStoreUrl: data.androidStoreUrl,
    });
    if (!listing) return null;
    const releaseNotes =
      typeof data.releaseNotes === "string" ? data.releaseNotes.trim() : "";

    return {
      latestVersion: data.latestVersion,
      ...listing,
      releaseNotes,
    };
  } catch {
    return null;
  }
}

export async function markStorePromptShown(
  version: string,
  now = Date.now(),
): Promise<void> {
  await AsyncStorage.setItem(
    STORE_PROMPT_KEY,
    JSON.stringify({ version, at: now }),
  ).catch(() => {});
}

export function openStoreUpdate(url: string): void {
  void Linking.openURL(url);
}

export function storeListingForPlatform(
  platform: typeof Platform.OS,
  urls: { iosStoreUrl?: unknown; androidStoreUrl?: unknown },
): Pick<StoreUpdateOffer, "storeUrl" | "storeName"> | null {
  if (platform === "ios") {
    return {
      storeUrl:
        typeof urls.iosStoreUrl === "string" && urls.iosStoreUrl
          ? urls.iosStoreUrl
          : DEFAULT_IOS_STORE_URL,
      storeName: "App Store",
    };
  }
  if (platform === "android") {
    return {
      storeUrl:
        typeof urls.androidStoreUrl === "string" && urls.androidStoreUrl
          ? urls.androidStoreUrl
          : DEFAULT_ANDROID_STORE_URL,
      storeName: "Google Play",
    };
  }
  return null;
}