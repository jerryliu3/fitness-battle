import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  openURL: vi.fn(),
  fetchWithTimeout: vi.fn(),
  updates: {
    isEnabled: true,
    checkForUpdateAsync: vi.fn(),
    fetchUpdateAsync: vi.fn(),
    reloadAsync: vi.fn(),
  },
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => state.storage.get(key) ?? null),
    setItem: vi.fn(async (key: string, val: string) => {
      state.storage.set(key, val);
    }),
  },
}));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { version: "0.4.0" } },
}));
vi.mock("expo-updates", () => state.updates);
vi.mock("react-native", () => ({
  Linking: { openURL: state.openURL },
  Platform: { OS: "ios" },
}));
vi.mock("./env", () => ({
  mobileEnv: { apiUrl: "https://test.local" },
}));
vi.mock("./fetch-with-timeout", () => ({
  fetchWithTimeout: state.fetchWithTimeout,
}));

import {
  chooseUpdatePrompt,
  isNewerVersion,
  storeListingForPlatform,
  markOtaPromptShown,
  markStorePromptShown,
  otaPromptThrottled,
  openStoreUpdate,
  probeStoreUpdateOffer,
  reloadForOtaUpdate,
  stageOtaUpdateForPrompt,
} from "./expo-ota";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("stageOtaUpdateForPrompt", () => {
  beforeEach(() => {
    vi.stubGlobal("__DEV__", false);
    state.storage.clear();
    state.updates.isEnabled = true;
    state.updates.checkForUpdateAsync.mockReset();
    state.updates.fetchUpdateAsync.mockReset();
    state.updates.reloadAsync.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("skips in development", async () => {
    vi.stubGlobal("__DEV__", true);
    await expect(stageOtaUpdateForPrompt()).resolves.toBe(false);
    expect(state.updates.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it("downloads when an update is available", async () => {
    state.updates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    state.updates.fetchUpdateAsync.mockResolvedValue({ isNew: true });
    await expect(stageOtaUpdateForPrompt()).resolves.toBe(true);
    expect(state.updates.fetchUpdateAsync).toHaveBeenCalled();
    expect(state.updates.reloadAsync).not.toHaveBeenCalled();
  });

  it("returns false when the bundle is current", async () => {
    state.updates.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
    await expect(stageOtaUpdateForPrompt()).resolves.toBe(false);
    expect(state.updates.fetchUpdateAsync).not.toHaveBeenCalled();
  });
});

describe("ota prompt throttle", () => {
  beforeEach(() => {
    state.storage.clear();
  });

  it("throttles for seven days after shown", async () => {
    const t0 = 1_700_000_000_000;
    await markOtaPromptShown(t0);
    await expect(otaPromptThrottled(t0 + 3 * DAY_MS)).resolves.toBe(true);
    await expect(otaPromptThrottled(t0 + 7 * DAY_MS)).resolves.toBe(false);
  });
});

describe("chooseUpdatePrompt", () => {
  const store = {
    latestVersion: "0.6.0",
    storeUrl: "https://example",
    storeName: "App Store" as const,
    releaseNotes: "",
  };

  it("prefers store over OTA when both apply", () => {
    expect(chooseUpdatePrompt(true, store)).toBe("store");
  });

  it("returns OTA when no store offer exists", () => {
    expect(chooseUpdatePrompt(true, null)).toBe("ota");
  });

  it("returns null when nothing is pending", () => {
    expect(chooseUpdatePrompt(false, null)).toBeNull();
  });
});

describe("isNewerVersion", () => {
  it("compares semver strings", () => {
    expect(isNewerVersion("0.4.1", "0.4.0")).toBe(true);
    expect(isNewerVersion("0.5.0", "0.4.9")).toBe(true);
    expect(isNewerVersion("0.4.0", "0.4.0")).toBe(false);
    expect(isNewerVersion("0.3.9", "0.4.0")).toBe(false);
  });
});

describe("probeStoreUpdateOffer", () => {
  beforeEach(() => {
    vi.stubGlobal("__DEV__", false);
    state.storage.clear();
    state.openURL.mockReset();
    state.fetchWithTimeout.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns an offer when prompt is enabled and a newer version exists", async () => {
    state.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({
        latestVersion: "0.5.0",
        promptStoreUpdate: true,
        releaseNotes: "Faster Apple Health sync",
        iosStoreUrl: "itms-apps://apps.apple.com/app/id6822939070",
      }),
    });

    const offer = await probeStoreUpdateOffer(1_700_000_000_000);
    expect(offer?.latestVersion).toBe("0.5.0");
    expect(offer?.storeName).toBe("App Store");
    expect(offer?.releaseNotes).toContain("Faster Apple Health sync");
  });

  it("stays silent when the server disables store prompts", async () => {
    state.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({
        latestVersion: "0.9.0",
        promptStoreUpdate: false,
      }),
    });
    await expect(probeStoreUpdateOffer(1_000_000)).resolves.toBeNull();
  });

  it("suppresses repeat prompts within seven days for the same version", async () => {
    state.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({ latestVersion: "0.5.0", promptStoreUpdate: true }),
    });
    const t0 = 1_700_000_000_000;
    await markStorePromptShown("0.5.0", t0);
    await expect(probeStoreUpdateOffer(t0 + 2 * DAY_MS)).resolves.toBeNull();
    await expect(probeStoreUpdateOffer(t0 + 7 * DAY_MS)).resolves.toMatchObject({
      latestVersion: "0.5.0",
    });
  });

  it("stays silent when on the latest version", async () => {
    state.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({ latestVersion: "0.4.0", promptStoreUpdate: true }),
    });
    await expect(probeStoreUpdateOffer(1_000_000)).resolves.toBeNull();
  });
});

describe("storeListingForPlatform", () => {
  it("maps iOS and Android store listings", () => {
    expect(
      storeListingForPlatform("ios", {
        iosStoreUrl: "itms-apps://ios.example",
      }),
    ).toEqual({ storeUrl: "itms-apps://ios.example", storeName: "App Store" });
    expect(
      storeListingForPlatform("android", {
        androidStoreUrl: "https://play.example/app",
      }),
    ).toEqual({ storeUrl: "https://play.example/app", storeName: "Google Play" });
    expect(storeListingForPlatform("web", {})).toBeNull();
  });
});

describe("store actions", () => {
  it("opens the App Store URL", () => {
    openStoreUpdate("itms-apps://example");
    expect(state.openURL).toHaveBeenCalledWith("itms-apps://example");
  });

  it("reloads for OTA", async () => {
    vi.stubGlobal("__DEV__", false);
    state.updates.reloadAsync.mockResolvedValue(undefined);
    await reloadForOtaUpdate();
    expect(state.updates.reloadAsync).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});