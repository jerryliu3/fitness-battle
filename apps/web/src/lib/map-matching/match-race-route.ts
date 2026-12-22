import "server-only";

import type { MapMatchMode } from "@fitness-battle/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "../env";
import {
  matchRaceRouteCatalogEntries,
  matchRaceRouteCatalogEntry,
  type MatchRaceRoutesOptions,
  type MatchRaceRoutesReport,
  type RaceRouteRow,
} from "./match-race-route-core";

export type { RaceRouteRow, MatchRaceRoutesReport };

export function matchRaceRouteCatalogEntryFromEnv(
  db: SupabaseClient,
  routeId: string,
  mode: MapMatchMode = "walk",
) {
  return matchRaceRouteCatalogEntry(db, routeId, serverEnv.geoapifyApiKey, mode);
}

export function matchRaceRouteCatalogEntriesFromEnv(
  db: SupabaseClient,
  options: Omit<MatchRaceRoutesOptions, "geoapifyApiKey">,
) {
  return matchRaceRouteCatalogEntries(db, { ...options, geoapifyApiKey: serverEnv.geoapifyApiKey });
}