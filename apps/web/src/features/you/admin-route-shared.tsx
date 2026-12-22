"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  MEDAL_GOLD,
  ONBOARDING_OVERTAKE_SURFACE_ID,
  buildMapboxStaticHeatmapUrl,
  type LngLat,
} from "@fitness-battle/shared";
import { webEnv } from "@/lib/env";
import { AppText } from "@/ui/section";
import { validateAdminRoute, type AdminRaceRoute, type AdminRaceRouteSummary } from "@/lib/admin-route-input";
import type { AdminRouteAssignment, AdminRouteSurface } from "@/lib/admin-route-overview";
import type { AdminWaveFieldParticipants } from "@/lib/admin-wave-participants";
import type { AdminFeedback, AdminNoticeTone } from "@/features/admin/components/admin-primitives";
import { RouteStaticPreview } from "@/components/routes/route-static-preview";
export { AdminTable } from "@/features/admin/components/admin-primitives";

type CatalogOverviewRow = AdminRaceRouteSummary & { frozenWeeks: number; upcomingWeeks: number; inRotation: boolean };
export type RouteOverview = {
  surfaces: AdminRouteSurface[];
  catalog: CatalogOverviewRow[];
  assignments: AdminRouteAssignment[];
  activeIds: string[];
  participantsByWave?: Record<string, AdminWaveFieldParticipants[]>;
};

type Draft = Omit<AdminRaceRoute, "coordinates" | "updated_at"> & { updated_at: string | null };
export const emptyRouteDraft = (): Draft => ({ id: "", name: "", location: "", is_active: true, updated_at: null });

export function formatWaveWhen(value: string) {
  return new Date(value).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
}

class AdminRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export function useAdminRouteApi() {
  const [busy, setBusy] = useState(false);
  const [receipt, setReceiptState] = useState<AdminFeedback | null>(null);
  const [notice, setNotice] = useState<AdminFeedback | null>(null);
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { generation.current++; pending.current?.abort(); }, []);

  function setNote(message: string, tone: AdminNoticeTone = "info") {
    setNotice(message ? { message, tone } : null);
  }
  function setReceipt(message: string, tone: AdminNoticeTone = "success") {
    setReceiptState({ message, tone });
  }

  async function perform(work: (signal: AbortSignal, current: () => boolean) => Promise<void>, kind: "action" | "read" = "action") {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const key = ++generation.current;
    const current = () => generation.current === key && !controller.signal.aborted;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    setBusy(true);
    setNotice(null);
    // An acknowledged mutation remains visible even when its follow-up read fails.
    if (kind === "action") setReceiptState(null);
    try {
      await work(controller.signal, current);
      if (controller.signal.aborted) throw new Error("Request aborted.");
    }
    catch (error) {
      if (generation.current === key) {
        const message = controller.signal.aborted
          ? kind === "read" ? "Refresh timed out. Try refreshing again." : "Request timed out. Reload before retrying a save."
          : error instanceof AdminRequestError && error.status === 409
            ? `Conflict: ${error.message}`
            : error instanceof Error ? error.message : "The admin request failed.";
        setNote(kind === "read" && !controller.signal.aborted ? `Refresh failed: ${message}` : message, "error");
      }
    } finally {
      clearTimeout(timeout);
      if (generation.current === key) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  async function read(url: string, signal: AbortSignal, body?: unknown, method: "POST" | "PATCH" = "POST") {
    const response = await fetch(url, {
      signal,
      cache: "no-store",
      ...(body === undefined ? {} : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new AdminRequestError(data?.error || "The admin request failed.", response.status);
    if (data === null) throw new Error("The admin response could not be read.");
    return data;
  }

  return { busy, receipt, notice, setNote, setReceipt, perform, read };
}

// Kept for legacy callers; visual hierarchy now belongs to AdminTable.
export const adminCell = { textAlign: "left" as const };

export function RouteMapPreview({ coordinates, name, height = 220 }: { coordinates: LngLat[]; name: string; height?: number }) {
  if (coordinates.length < 2) return <p className="fb-copy">Import coordinates to preview the course on a map.</p>;
  return (
    <RouteStaticPreview
      coordinates={coordinates}
      width={640}
      height={height}
      showPlayBadge={false}
      strokeColor="142b3b"
      alt={`Map preview for ${name}`}
      className="!rounded-xl"
    />
  );
}

/** Raw vs snapped paths on one Mapbox static map (ink = catalog GPS, gold = matched). */
export function RouteMapComparePreview({
  raw,
  matched,
  name,
  height = 260,
}: {
  raw: LngLat[];
  matched: LngLat[];
  name: string;
  height?: number;
}) {
  const imageUrl = useMemo(() => {
    const token = webEnv.mapboxAccessToken;
    if (!token || raw.length < 2 || matched.length < 2) return null;
    return buildMapboxStaticHeatmapUrl({
      mapboxToken: token,
      width: 640,
      height,
      mapStyle: "mapbox/outdoors-v12",
      padding: 48,
      routes: [
        { coordinates: raw, color: "637482", width: 5, opacity: 0.9 },
        { coordinates: matched, color: MEDAL_GOLD.srgbHex, width: 4, opacity: 0.95 },
      ],
    });
  }, [raw, matched, height]);

  if (raw.length < 2 || matched.length < 2) {
    return <p className="fb-copy">Need raw and matched geometry to compare.</p>;
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={`Raw and matched overlay for ${name}`}
          loading="lazy"
          decoding="async"
          className="!rounded-xl"
          style={{ width: "100%", height: "auto", border: "1px solid var(--line)" }}
        />
      ) : (
        <RouteMapPreview coordinates={raw} name={`${name} raw`} height={height} />
      )}
      <p className="fb-copy" style={{ margin: 0, display: "flex", gap: 12, flexWrap: "wrap" }}>
        <AppText as="span" role="caption"><span style={{ color: "#637482" }}>■</span> Raw catalog GPS</AppText>
        <AppText as="span" role="caption"><span style={{ color: MEDAL_GOLD.srgb }}>■</span> Geoapify matched</AppText>
      </p>
    </div>
  );
}

export function onboardingSurfaceRouteId(surfaces: AdminRouteSurface[]) {
  return surfaces.find(surface => surface.id === ONBOARDING_OVERTAKE_SURFACE_ID)?.assignedRouteId ?? "";
}

export async function saveRouteDraft(
  read: ReturnType<typeof useAdminRouteApi>["read"],
  draft: Draft,
  coordinates: string,
  signal: AbortSignal,
) {
  const input = validateAdminRoute({ ...draft, updatedAt: draft.updated_at, coordinates: JSON.parse(coordinates) });
  const { route } = await read("/api/admin/routes", signal, input);
  return route as AdminRaceRoute;
}