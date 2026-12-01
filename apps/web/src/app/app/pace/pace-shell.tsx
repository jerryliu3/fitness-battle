"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { RACE_DISTANCES } from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { AppHeading } from "@/ui/section";
import { useRaceFavorites } from "./favorites";
import { coursePreviewsMemoryCache } from "./race-explorer";
import { SegmentedToggle } from "./segmented-toggle";

const ReplayPlayer = dynamic(
  () => import("./replay/replay-player").then(m => m.ReplayPlayer),
  { ssr: false },
);

type ActiveTab = "observatory" | "replay";

type AuthPromptDetail = {
  action: "save" | "pin";
  target?: string;
};

function PaceShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const { state } = useCompete();
  const saved = useRaceFavorites();

  const isReplayRoute = pathname.includes("/pace/replay") || pathname.includes("/standings/replay");
  const isSubPage =
    pathname.includes("/pace/saved") ||
    pathname.includes("/pace/coverage") ||
    pathname.includes("/pace/compare") ||
    pathname.includes("/pace/history") ||
    pathname.includes("/pace/search") ||
    pathname.includes("/pace/trends") ||
    pathname.includes("/pace/result/") ||
    pathname.includes("/pace/athlete/");

  const [activeTab, setActiveTab] = useState<ActiveTab>(isReplayRoute ? "replay" : "observatory");
  const [replayVisited, setReplayVisited] = useState<boolean>(isReplayRoute);
  const [hasObservatoryChildren, setHasObservatoryChildren] = useState<boolean>(!isReplayRoute && !isSubPage);
  const [authPrompt, setAuthPrompt] = useState<AuthPromptDetail | null>(null);

  const initialDistance =
    searchParams.get("distance") ||
    pathname.match(/\/pace\/(5k|10k|half-marathon|marathon)/)?.[1] ||
    "marathon";

  const [observatoryState, setObservatoryState] = useState<{
    search: string;
    distance: string;
    sex: string;
    singleEdition: string;
  }>(() => ({
    search: !isReplayRoute && !isSubPage ? searchParams.toString() : "",
    distance: initialDistance,
    sex: searchParams.get("sex") || "all",
    singleEdition:
      !isReplayRoute && !isSubPage && !searchParams.get("editions")
        ? (searchParams.get("edition") || "")
        : "",
  }));

  const [replayScope, setReplayScope] = useState<{
    edition: string;
    distance: string;
    sex: string;
    clock: string;
    ids: string;
  }>(() => ({
    edition: isReplayRoute ? (searchParams.get("edition") || "") : "",
    distance: initialDistance,
    sex: searchParams.get("sex") || "all",
    clock: searchParams.get("clock") || "chip",
    ids: isReplayRoute ? (searchParams.get("ids") ?? "") : "",
  }));

  useEffect(() => {
    if (isSubPage) {
      setHasObservatoryChildren(false);
      return;
    }
    if (isReplayRoute) {
      setActiveTab("replay");
      setReplayVisited(true);
    } else {
      setActiveTab("observatory");
      setHasObservatoryChildren(true);
    }
  }, [isReplayRoute, isSubPage]);

  useEffect(() => {
    if (!isReplayRoute || hasObservatoryChildren) return;
    setReplayScope({
      edition: searchParams.get("edition") || "",
      distance: searchParams.get("distance") || "marathon",
      sex: searchParams.get("sex") || "all",
      clock: searchParams.get("clock") || "chip",
      ids: searchParams.get("ids") ?? "",
    });
  }, [isReplayRoute, hasObservatoryChildren, searchParams]);

  function buildReplayUrl(scope: { edition: string; distance: string; sex: string; ids: string }) {
    const q = new URLSearchParams({ distance: scope.distance || "marathon" });
    if (scope.edition) q.set("edition", scope.edition);
    if (scope.sex && scope.sex !== "all") q.set("sex", scope.sex);
    if (scope.ids) q.set("ids", scope.ids);
    return `/app/standings/replay?${q.toString()}`;
  }

  // Listen for custom in-memory tab switch requests from RaceExplorer ("View Replay" / "Replay performance")
  useEffect(() => {
    const onOpenReplay = (ev: Event) => {
      const detail = (ev as CustomEvent<{ edition?: string; distance?: string; sex?: string; clock?: string; ids?: string }>).detail;
      const nextScope = {
        edition: detail?.edition ?? "",
        distance: detail?.distance || observatoryState.distance || "marathon",
        sex: detail?.sex || observatoryState.sex || "all",
        clock: detail?.clock || "chip",
        ids: detail?.ids ?? "",
      };
      setReplayScope(nextScope);
      setReplayVisited(true);
      setActiveTab("replay");
      const nextUrl = buildReplayUrl(nextScope);
      if (hasObservatoryChildren && !isSubPage) {
        window.history.replaceState(null, "", nextUrl);
      } else {
        router.push(nextUrl, { scroll: false });
      }
    };

    const onObservatoryScope = (ev: Event) => {
      const detail = (ev as CustomEvent<{ search: string; distance: string; sex: string; singleEdition: string }>).detail;
      if (detail) setObservatoryState(detail);
    };

    const onReplayScope = (ev: Event) => {
      const detail = (ev as CustomEvent<{ edition: string; distance: string; sex: string; ids: string }>).detail;
      if (!detail) return;
      setReplayScope(prev => {
        const next = { ...prev, ...detail };
        if (activeTab === "replay") {
          window.history.replaceState(null, "", buildReplayUrl(next));
        }
        return next;
      });
    };

    window.addEventListener("ovt:open-replay", onOpenReplay);
    window.addEventListener("ovt:observatory-scope", onObservatoryScope);
    window.addEventListener("ovt:replay-scope", onReplayScope);
    return () => {
      window.removeEventListener("ovt:open-replay", onOpenReplay);
      window.removeEventListener("ovt:observatory-scope", onObservatoryScope);
      window.removeEventListener("ovt:replay-scope", onReplayScope);
    };
  }, [observatoryState.distance, observatoryState.sex, hasObservatoryChildren, isSubPage, activeTab, router]);

  // Listen for signed-out Save / Pin account creation prompts
  useEffect(() => {
    const onRequireAuth = (ev: Event) => {
      const detail = (ev as CustomEvent<AuthPromptDetail>).detail ?? { action: "save" };
      setAuthPrompt(detail);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setAuthPrompt(null);
    };
    window.addEventListener("ovt:require-auth", onRequireAuth);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("ovt:require-auth", onRequireAuth);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const isSaved = pathname.includes("/pace/saved");
  const displayName = state?.name || user?.displayName || (user?.email ? user.email.split("@")[0] : null);
  const savedCount = user && saved.ready ? saved.ids.length : 0;

  function switchTab(target: ActiveTab) {
    if (target === "replay") {
      setReplayVisited(true);
      let nextScope = replayScope;
      if (!replayScope.edition && observatoryState.singleEdition) {
        const distObj = RACE_DISTANCES.find(d => d.slug === observatoryState.distance);
        const previews = coursePreviewsMemoryCache.data;
        const previewKey = `${observatoryState.singleEdition}:${distObj?.stored ?? "marathon"}`;
        const canReplay = !previews || Boolean(previews[previewKey] && previews[previewKey].length >= 2);
        if (canReplay) {
          nextScope = {
            ...replayScope,
            edition: observatoryState.singleEdition,
            distance: observatoryState.distance || replayScope.distance || "marathon",
            sex: observatoryState.sex || replayScope.sex || "all",
            ids: "",
          };
          setReplayScope(nextScope);
        }
      }
      const nextUrl = buildReplayUrl(nextScope);
      setActiveTab("replay");
      if (hasObservatoryChildren && !isSubPage) {
        window.history.replaceState(null, "", nextUrl);
      } else {
        router.push(nextUrl, { scroll: false });
      }
      return;
    }

    const q = new URLSearchParams({ distance: observatoryState.distance || replayScope.distance || "marathon" });
    if (observatoryState.sex && observatoryState.sex !== "all") q.set("sex", observatoryState.sex);
    const nextUrl = observatoryState.search
      ? `/app/standings/all-time?${observatoryState.search}`
      : `/app/standings/all-time?${q.toString()}`;
    setActiveTab("observatory");
    if (hasObservatoryChildren && !isSubPage) {
      window.history.replaceState(null, "", nextUrl);
    } else {
      router.push(nextUrl, { scroll: false });
    }
  }

  return (
    <div className="rankings-shell ovt-shell">
      <header className="ovt-mast">
        <div className="ovt-brand-group">
          <button
            type="button"
            className="ovt-brand"
            onClick={() => switchTab("observatory")}
          >
            <img
              src="/brand/overtaek/mark-transparent.png"
              alt=""
              aria-hidden="true"
              className="ovt-brandmark-img"
              width={30}
              height={30}
            />
            <span>overtaek</span>
          </button>
        </div>

        <nav aria-label="Overview and Replay destinations">
          <SegmentedToggle
            ariaLabel="Overview and Replay destinations"
            value={isSubPage ? ("" as ActiveTab) : activeTab}
            options={[
              { value: "observatory", label: "Overview" },
              { value: "replay", label: "▶ Replay Studio" },
            ]}
            onChange={switchTab}
          />
        </nav>

        <div className="ovt-mast-right">
          {user ? (
            <Link
              href="/pace/saved"
              className={`ovt-util-pill ${isSaved ? "active" : ""}`}
              title="Saved results and comparisons"
            >
              {savedCount > 0 ? `★ Saved (${savedCount})` : "☆ Saved"}
            </Link>
          ) : (
            <button
              type="button"
              className="ovt-util-pill"
              title="Save races and athlete finishes"
              onClick={() => setAuthPrompt({ action: "save", target: "your saved results list" })}
            >
              ☆ Saved
            </button>
          )}
          {user && (
            <Link href="/you" className="ovt-account on" title="Your athlete profile">
              ✦ {displayName || "Athlete"}
            </Link>
          )}
        </div>
      </header>

      <div className="ovt-page">
        {/* Keep Observatory and Replay Studio mounted in memory so toggling is instant */}
        {isSubPage ? (
          children
        ) : (
          <>
            <div
              className="ovt-tab-pane"
              style={{ display: activeTab === "observatory" ? "block" : "none" }}
              aria-hidden={activeTab !== "observatory"}
            >
              {hasObservatoryChildren ? children : null}
            </div>
            {(replayVisited || isReplayRoute) && (
              <div
                className="ovt-tab-pane"
                style={{ display: activeTab === "replay" ? "block" : "none" }}
                aria-hidden={activeTab !== "replay"}
              >
                {!hasObservatoryChildren && isReplayRoute ? (
                  children
                ) : (
                  <main className="rankings-wrap ovt-replay-main">
                    <div className="ovt-heading">
                      <div>
                        <span className="ovt-kicker">REPLAY STUDIO</span>
                        <AppHeading level={1} role="display">Watch the field unfold.</AppHeading>
                      </div>
                    </div>
                    <ReplayPlayer
                      active={activeTab === "replay"}
                      scope={{
                        edition: replayScope.edition,
                        distance: replayScope.distance,
                        sex: replayScope.sex,
                        clock: replayScope.clock,
                      }}
                      initialIds={replayScope.ids}
                    />
                  </main>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Account Creation Popup Modal for Signed-Out Save / Pin */}
      {authPrompt && (
        <div
          className="ovt-scrim"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ovt-auth-modal-title"
          onClick={e => {
            if (e.target === e.currentTarget) setAuthPrompt(null);
          }}
        >
          <div className="ovt-modal ovt-auth-modal">
            <div className="ovt-modal-head">
              <div>
                <span className="ovt-kicker">
                  {authPrompt.action === "pin" ? "PIN TO OVERVIEW" : "SAVE TO OVERTAEK"}
                </span>
                <AppHeading id="ovt-auth-modal-title" level={2} role="heading">
                  {authPrompt.action === "pin"
                    ? "Pin athletes & track your place on the curve."
                    : "Save races & finishes to your watchlist."}
                </AppHeading>
              </div>
              <button
                type="button"
                className="ovt-btn"
                onClick={() => setAuthPrompt(null)}
                aria-label="Close account prompt"
              >
                ✕
              </button>
            </div>

            <p className="ovt-auth-lead">
              Create a free Overtaek account to unlock{" "}
              {authPrompt.target ? <b>{authPrompt.target}</b> : authPrompt.action === "pin" ? "pinned chart comparisons" : "saved finishes and race watchlists"}{" "}
              across Overview and Replay Studio.
            </p>

            <ul className="ovt-auth-perks">
              <li>
                <span>📌</span>
                <div>
                  <b>Pin athletes to the distribution chart</b>
                  <small>Benchmark any finisher or your own PR against 186,000+ marathon results.</small>
                </div>
              </li>
              <li>
                <span>★</span>
                <div>
                  <b>Save race editions &amp; build your replay watchlist</b>
                  <small>Bookmark athletes and jump straight into head-to-head course replays.</small>
                </div>
              </li>
              <li>
                <span>↗</span>
                <div>
                  <b>Overlay your personal Strava &amp; Overtaek efforts</b>
                  <small>See your exact percentile against every major marathon field.</small>
                </div>
              </li>
            </ul>

            <div className="ovt-auth-actions">
              <Link
                href={`/signup?next=${encodeURIComponent(pathname || "/app/pace")}`}
                className="ovt-btn gold ovt-auth-cta"
                onClick={() => setAuthPrompt(null)}
              >
                Create free account →
              </Link>
              <Link
                href={`/login?next=${encodeURIComponent(pathname || "/app/pace")}`}
                className="ovt-btn ovt-auth-cta"
                onClick={() => setAuthPrompt(null)}
              >
                Sign in
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function PaceShell({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="rankings-shell ovt-shell">
          <header className="ovt-mast">
            <div className="ovt-brand-group">
              <span className="ovt-brand">
                <img
              src="/brand/overtaek/mark-transparent.png"
              alt=""
              aria-hidden="true"
              className="ovt-brandmark-img"
              width={30}
              height={30}
            />
                <span>overtaek</span>
              </span>
            </div>
          </header>
          <div className="ovt-page">{children}</div>
        </div>
      }
    >
      <PaceShellInner>{children}</PaceShellInner>
    </Suspense>
  );
}
