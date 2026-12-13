/** Keep the normal static export. The optional study preview runs only in the browser,
 * avoiding server evaluation of native account/storage modules during design review. */
const fs = require("fs");
const path = require("path");

const localMetroFallbackPlugin = path.resolve(__dirname, "plugins/withLocalMetroFallback.js");

module.exports = ({ config }) => {
  const mapboxAccessToken = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();
  if (process.env.EAS_BUILD === "true") {
    if (!mapboxAccessToken?.startsWith("pk.")) throw new Error("Set EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN to a public Mapbox token before building.");
    if (!config.plugins?.some(plugin => (Array.isArray(plugin) ? plugin[0] : plugin) === "@rnmapbox/maps")) throw new Error("The native Mapbox config plugin is required for this build.");
  }
  return ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    "./plugins/withOptionalPortraitAndroid.js",
    "./plugins/withMedalGold.js",
    ...(fs.existsSync(localMetroFallbackPlugin) ? [localMetroFallbackPlugin] : []),
    "expo-localization",
    [
      "@sentry/react-native/expo",
      {
        url: "https://sentry.io/",
        organization: "overtaek",
        project: "overtaek-mobile",
      },
    ],
  ],
  ios: { ...config.ios, infoPlist: { ...config.ios?.infoPlist, MGLMapboxMetricsEnabledSettingShownInApp: true } },
  extra: { ...config.extra, ...(mapboxAccessToken ? { mapboxAccessToken } : {}) },
  web: {
    ...config.web,
    output:
      process.env.OVERTAEK_STUDY_PREVIEW === "1"
        ? "single"
        : (config.web?.output ?? "static"),
  },
  });
};
