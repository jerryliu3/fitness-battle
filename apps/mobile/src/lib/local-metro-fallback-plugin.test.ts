import { describe, expect, it } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { patchIosAppDelegate } = require("../../plugins/withLocalMetroFallback");

const SAMPLE_SWIFT_APP_DELEGATE = `  override func bundleURL() -> URL? {
#if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: ".expo/.virtual-metro-entry")
#else
    return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }`;

describe("withLocalMetroFallback", () => {
  it("patches Swift bundleURL() on device to construct direct Metro URL from ip.txt without blocking /status", () => {
    const patched = patchIosAppDelegate(SAMPLE_SWIFT_APP_DELEGATE);
    expect(patched).toContain("#if !targetEnvironment(simulator)");
    expect(patched).toContain('Bundle.main.path(forResource: "ip", ofType: "txt")');
    expect(patched).toContain("RCTBundleURLProvider.jsBundleURL(");
    expect(patched).toContain('Bundle.main.url(forResource: "main", withExtension: "jsbundle")');
    expect(patchIosAppDelegate(patched)).toBe(patched);
  });
});
