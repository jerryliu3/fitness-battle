import { RACE_DISTANCES, raceEventGroups, raceQuery } from "@fitness-battle/shared";
import { loadRaceCoverage, loadReplayCoursePreviews } from "@/lib/race-results";
import { AppHeading } from "@/ui/section";
import { ReplayPlayer } from "./replay-player";

export const dynamic = "force-dynamic";

export default async function ReplayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params.set(key, value);
  }
  const query = raceQuery(params);
  const clock = ["chip", "gun"].includes(params.get("clock") ?? "") ? (params.get("clock") as string) : "chip";
  const [inventory, previews] = await Promise.allSettled([
    loadRaceCoverage(),
    loadReplayCoursePreviews(),
  ]);
  const coverage = inventory.status === "fulfilled" ? inventory.value : null;
  const coursePreviews = previews.status === "fulfilled" ? previews.value : {};

  const allGroups = coverage ? raceEventGroups(coverage, "all") : [];
  const requestedDistance = RACE_DISTANCES.find(d => d.slug === params.get("distance"));

  const activeEditionId = query.editionId && !query.editionError ? query.editionId : null;
  let activeDistance = requestedDistance ?? RACE_DISTANCES.find(d => d.slug === "marathon") ?? RACE_DISTANCES[0];

  if (!requestedDistance && activeEditionId) {
    const matchingGroup = allGroups.find(g => g.edition_id === activeEditionId);
    if (matchingGroup) {
      activeDistance = RACE_DISTANCES.find(d => d.stored === matchingGroup.distance_slug) ?? activeDistance;
    }
  }

  return (
    <main className="rankings-wrap ovt-replay-main">
      <div className="ovt-heading">
        <div>
          <span className="ovt-kicker">REPLAY STUDIO</span>
          <AppHeading level={1} role="display">Watch the field unfold.</AppHeading>
        </div>
      </div>
      <ReplayPlayer
        scope={{
          edition: activeEditionId ? String(activeEditionId) : "",
          distance: activeDistance.slug,
          sex: params.get("sex") === "all" ? "all" : query.sex,
          clock,
        }}
        initialIds={params.get("ids") ?? ""}
        initialCoverage={coverage}
        initialCoursePreviews={coursePreviews}
      />
    </main>
  );
}
