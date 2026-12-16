/** Vitest stub so transforms never load RN's flow `import typeof` entry. */
export const Platform = { OS: "ios" as const, select: <T>(spec: { ios?: T; android?: T; default?: T }) => spec.ios ?? spec.default };
export const View = "View";
export const Text = "Text";
export const StyleSheet = { create: <T>(s: T): T => s, absoluteFill: {}, hairlineWidth: 1 };
export const NativeModules = {};
export const TurboModuleRegistry = { get: () => null, getEnforcing: () => ({}) };
export const AppState = { currentState: "active" as const, addEventListener: () => ({ remove() {} }) };
export const useColorScheme = () => "light" as const;
export const useWindowDimensions = () => ({ width: 390, height: 844, fontScale: 1, scale: 3 });
export const Animated = {
  View: "AnimatedView",
  Value: class {
    constructor(public v = 0) {}
    setValue(v: number) {
      this.v = v;
    }
    interpolate() {
      return 0;
    }
  },
  timing: () => ({ start() {}, stop() {} }),
  stagger: () => ({ start() {}, stop() {} }),
  event: () => () => {},
  createAnimatedComponent: (c: unknown) => c,
};
export const Easing = { out: (f: unknown) => f, cubic: () => 0, linear: "linear" };
export const Pressable = "Pressable";
export const ScrollView = "ScrollView";
export const Modal = "Modal";
export const ActivityIndicator = "ActivityIndicator";
export const Image = "Image";
export const TextInput = "TextInput";
export const Switch = "Switch";
export const Alert = { alert: () => {} };
export const BackHandler = { addEventListener: () => ({ remove() {} }) };
export const Dimensions = { get: () => ({ width: 390, height: 844 }) };
export const PanResponder = { create: (h: unknown) => ({ panHandlers: h }) };
export const Appearance = { setColorScheme: () => {} };
export const AccessibilityInfo = { isReduceMotionEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }) };
export const ImageBackground = "ImageBackground";
export const Keyboard = { dismiss: () => {} };
export const Linking = { openURL: () => Promise.resolve(true) };
export const Share = { share: () => Promise.resolve({}) };
export const TouchableOpacity = "TouchableOpacity";
export const Clipboard = { setString: () => {} };
