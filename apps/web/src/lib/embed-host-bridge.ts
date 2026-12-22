type NativeBridge = { postMessage(payload: string): void };

function nativeBridge(): NativeBridge | undefined {
  return (window as Window & { ReactNativeWebView?: NativeBridge }).ReactNativeWebView;
}

/** Post JSON to the RN WebView shim; returns false when missing or the iOS host throws. */
export function postToNativeWebView(payload: string): boolean {
  const native = nativeBridge();
  if (!native) return false;
  try {
    native.postMessage(payload);
    return true;
  } catch {
    // react-native-webview on iOS reads window.webkit.messageHandlers inside postMessage.
    return false;
  }
}

/** Emit a type-only readiness signal to native, else an embedding iframe parent. */
export function signalEmbedHost(type: string, parentTargetOrigin: string): void {
  const message = { type };
  if (postToNativeWebView(JSON.stringify(message))) return;
  if (window.parent !== window) window.parent.postMessage(message, parentTargetOrigin);
}

/** Post structured data to native and, when embedded, mirror to the parent frame. */
export function postEmbedHostMessage(data: object, parentTargetOrigin = "*"): void {
  postToNativeWebView(JSON.stringify(data));
  if (window.parent !== window) window.parent.postMessage(data, parentTargetOrigin);
}