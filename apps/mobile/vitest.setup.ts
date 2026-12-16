import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { vi } from "vitest";

const mobileRoot = path.dirname(fileURLToPath(import.meta.url));
const reactNativeShim = path.resolve(mobileRoot, "vitest/react-native-shim.ts");
const nodeRequire = createRequire(import.meta.url);
// Vitest may externalize react-native and load Flow syntax via Node require on CI runners.
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
const nodeModule = nodeRequire("node:module") as any;
const resolveFilename = nodeModule._resolveFilename as (
  request: string,
  parent: unknown,
  ...rest: unknown[]
) => string;
nodeModule._resolveFilename = function (
  request: string,
  parent: unknown,
  ...rest: unknown[]
): string {
  if (request === "react-native" || request.startsWith("react-native/")) {
    return resolveFilename.call(this, reactNativeShim, parent, ...rest);
  }
  return resolveFilename.call(this, request, parent, ...rest);
};

process.env.EXPO_OS ??= "ios";

class ExpoTestEventEmitter {
  addListener() {
    return { remove() {} };
  }
  removeAllListeners() {}
  emit() {}
}

vi.mock("react-native", () => import("./vitest/react-native-shim"));

/** React Native / Expo packages expect a Metro-style global in unit tests. */
const expoRuntime = globalThis as typeof globalThis & { __DEV__?: boolean };
expoRuntime.__DEV__ = true;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const expoGlobal = (expoRuntime as any).expo ?? ((expoRuntime as any).expo = {});
expoGlobal.EventEmitter = ExpoTestEventEmitter;

vi.mock("expo-modules-core", () => ({
  EventEmitter: ExpoTestEventEmitter,
  requireNativeModule: () => ({}),
  requireOptionalNativeModule: () => null,
}));

vi.mock("expo-constants", () => ({
  default: {
    expoConfig: { extra: {} },
    executionEnvironment: "storeClient",
  },
}));

vi.mock("expo", () => ({
  requireNativeView: () => "View",
  requireOptionalNativeModule: () => null,
  requireNativeModule: () => ({}),
}));

vi.mock("expo-apple-authentication", () => ({
  AppleAuthenticationButton: "AppleAuthenticationButton",
  AppleAuthenticationButtonType: { CONTINUE: "continue" },
  AppleAuthenticationButtonStyle: { BLACK: "black", WHITE: "white" },
  AppleAuthenticationScope: { FULL_NAME: "fullName", EMAIL: "email" },
  isAvailableAsync: vi.fn().mockResolvedValue(false),
  signInAsync: vi.fn(),
}));

vi.mock("expo-haptics", () => ({
  selectionAsync: vi.fn().mockResolvedValue(undefined),
  impactAsync: vi.fn().mockResolvedValue(undefined),
  notificationAsync: vi.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Soft: "soft", Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));

vi.mock("react-native-url-polyfill", () => ({}));
vi.mock("react-native-url-polyfill/auto", () => ({}));
vi.mock("react-native-screens", () => ({ FullWindowOverlay: "FullWindowOverlay" }));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Svg: "Svg",
  G: "SvgG",
  Line: "SvgLine",
  Polyline: "SvgPolyline",
  Path: "SvgPath",
  Circle: "SvgCircle",
  Ellipse: "SvgEllipse",
  Rect: "SvgRect",
  Text: "SvgText",
  Defs: "SvgDefs",
  LinearGradient: "SvgLinearGradient",
  RadialGradient: "SvgRadialGradient",
  Stop: "SvgStop",
  ClipPath: "SvgClipPath",
  Mask: "SvgMask",
  Pattern: "SvgPattern",
  Polygon: "SvgPolygon",
  Image: "SvgImage",
}));

// Rank art is required() as PNG. Stub image extensions when Vite does not rewrite them.
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
const Module = require("node:module");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
if (Module && Module._extensions) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Module._extensions[".png"] = (m: any) => { m.exports = 1; };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Module._extensions[".jpg"] = (m: any) => { m.exports = 1; };
}
