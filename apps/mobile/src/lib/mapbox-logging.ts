import { LogBox } from "react-native";
import { Logger } from "@rnmapbox/maps";

const TRANSIENT_TILE_LOAD = /Failed to load tile|MapLoad error|HTTP status code 429|Too Many Requests/i;

let configured = false;

/** Downgrade transient Mapbox tile rate limits so they do not surface as LogBox fatals. */
export function configureMapboxLogging() {
  if (configured) return;
  configured = true;

  Logger.setLogCallback((log) => {
    if (log.level === "error" && TRANSIENT_TILE_LOAD.test(log.message)) {
      return true;
    }
    return false;
  });

  LogBox.ignoreLogs([
    /Mapbox \[error\].*Failed to load tile/i,
    /HTTP status code 429/i,
  ]);
}