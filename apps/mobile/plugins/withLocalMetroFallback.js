const { withAppDelegate } = require("expo/config-plugins");

const OLD_DEBUG_BLOCK = `    #if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: ".expo/.virtual-metro-entry")
#else`;

const NEW_DEBUG_BLOCK = `#if DEBUG
    let settings = RCTBundleURLProvider.sharedSettings()
    let port = (Bundle.main.object(forInfoDictionaryKey: "RCTMetroPort") as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines)
    let metroPort = (port?.isEmpty == false) ? port! : "8081"
    let configured = settings.jsLocation?.trimmingCharacters(in: .whitespacesAndNewlines)
    let bundledIp = Bundle.main.path(forResource: "ip", ofType: "txt")
      .flatMap { try? String(contentsOfFile: $0, encoding: .utf8) }?
      .trimmingCharacters(in: .whitespacesAndNewlines)
#if !targetEnvironment(simulator)
    // On physical devices, bypass the blocking synchronous /status probe in
    // RCTBundleURLProvider.jsBundleURL(forBundleRoot:) so fresh installs never
    // stall the main run loop or return nil ("No script URL provided") while iOS
    // waits on the Local Network permission prompt.
    if let host = (configured?.isEmpty == false ? configured : bundledIp), !host.isEmpty {
      let hostPort = host.contains(":") ? host : "\\(host):\\(metroPort)"
      if let directUrl = RCTBundleURLProvider.jsBundleURL(
        forBundleRoot: ".expo/.virtual-metro-entry",
        packagerHost: hostPort,
        enableDev: settings.enableDev,
        enableMinification: settings.enableMinification,
        inlineSourceMap: settings.inlineSourceMap
      ) {
        return directUrl
      }
    }
#endif
    if let url = settings.jsBundleURL(forBundleRoot: ".expo/.virtual-metro-entry") {
      return url
    }
    if let host = (configured?.isEmpty == false ? configured : bundledIp), !host.isEmpty {
      let hostPort = host.contains(":") ? host : "\\(host):\\(metroPort)"
      if let fallbackUrl = RCTBundleURLProvider.jsBundleURL(
        forBundleRoot: ".expo/.virtual-metro-entry",
        packagerHost: hostPort,
        enableDev: settings.enableDev,
        enableMinification: settings.enableMinification,
        inlineSourceMap: settings.inlineSourceMap
      ) {
        return fallbackUrl
      }
    }
    return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#else`;

function patchIosAppDelegate(contents) {
  if (contents.includes("bypass the blocking synchronous /status probe")) {
    return contents;
  }
  const match = contents.match(/#if DEBUG\s*\n\s*return RCTBundleURLProvider\.sharedSettings\(\)\.jsBundleURL\(forBundleRoot: "\.expo\/\.virtual-metro-entry"\)\s*\n#else/);
  if (!match) {
    throw new Error("withLocalMetroFallback: expected standard Expo #if DEBUG bundleURL() in AppDelegate.swift");
  }
  return contents.replace(match[0], NEW_DEBUG_BLOCK);
}

function withLocalMetroFallback(config) {
  return withAppDelegate(config, (modConfig) => {
    if (modConfig.modResults.language !== "swift") {
      return modConfig;
    }
    modConfig.modResults.contents = patchIosAppDelegate(modConfig.modResults.contents);
    return modConfig;
  });
}

module.exports = withLocalMetroFallback;
module.exports.patchIosAppDelegate = patchIosAppDelegate;
module.exports.OLD_DEBUG_BLOCK = OLD_DEBUG_BLOCK;
