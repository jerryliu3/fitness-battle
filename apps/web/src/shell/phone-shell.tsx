"use client";
import { RankAvatar } from "@/ui/rank-symbol";

import { useAuth } from "@/components/auth-context";
import { WeekReveal } from "@/features/split/components/week-reveal";
import { useCompete, useCompeteFieldRefresh } from "@/components/compete-context";
import { ArenaScreen } from "@/features/arena/arena-screen";
import { FieldScreen } from "@/features/field/field-screen";
import { TodayScreen } from "@/features/today/today-screen";
import { AthletePage, ProgressPage } from "@/features/you/you-route";
import {
  weeklyActivityStreak, competeNow, effectiveRankSymbol,
  APP_ICON_PATHS,
  SHELL_TABS,
  canAccessDebugMenu,
  isShellTabId,
  shellTabFromPath,
  stripWebProductPrefix,
  webProductPath,
  type ShellTabId,
} from "@fitness-battle/shared";
import { playCue } from "@/lib/haptics";
import * as ScrollArea from "@radix-ui/react-scroll-area";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EffortRail } from "@/features/progress/effort-rail";
import { ApplicationBootGate } from "./application-boot-gate";
import { ShellBootReadiness } from "./shell-boot-readiness";
import { DebugEventMenu } from "./debug-event-menu";
import { isCompeteDataReady } from "./boot-gate";
import "./shell.css";

function renderTab(
  tabId: ShellTabId,
  accountKey: string,
  tabActive: boolean,
  onCompeteExit?: () => void,
): ReactNode {
  switch (tabId) {
    case "today":
      return <TodayScreen />;
    case "arena":
      return <ArenaScreen tabActive={tabActive} onExit={onCompeteExit} />;
    case "field":
      return <FieldScreen />;
    case "you":
      return <ProgressPage key={accountKey} />;
  }
}

export function PhoneShell({
  children,
  hideTabs = false,
}: {
  children: ReactNode;
  hideTabs?: boolean;
}) {
  const path = usePathname();
  const productPath = stripWebProductPrefix(path ?? "/");
  const router = useRouter();
  const reduce = useReducedMotion();
  const { user, loading } = useAuth();
  const {
    state,
    loadStatus,
    retryLoad,
    dispatch,
  } = useCompete();
  const [clock, setClock] = useState(0);
  useEffect(() => { const timer = setInterval(() => setClock(value => value + 1), 60_000); return () => clearInterval(timer); }, []);
  const streak = useMemo(() => state ? weeklyActivityStreak(state.activities, competeNow(state)) : null, [state, clock]);
  const tab = shellTabFromPath(path);
  const onAthlete = productPath.startsWith("/athlete");
  const progressDetail =
    productPath.startsWith("/you/") && productPath !== "/you";
  useCompeteFieldRefresh(!hideTabs && (tab?.id === "arena" || tab?.id === "field"));
  const bottomNavigation = useRef(false);
  const [animateDestination, setAnimateDestination] = useState(false);
  useLayoutEffect(() => { setAnimateDestination(!bottomNavigation.current); bottomNavigation.current = false; }, [path]);
  const [intent, setIntent] = useState<ShellTabId | null>(null);
  const matched = tab?.id ?? null;
  const active = onAthlete ? null : intent ?? matched;
  const competeOrigin = useRef<ShellTabId>("arena");
  if (active && active !== "arena") competeOrigin.current = active;
  const accountKey = user?.id ?? "guest";
  const [visited, setVisited] = useState<Set<ShellTabId>>(
    () => new Set(["today", "arena"]),
  );

  useEffect(() => {
    if (active && isShellTabId(active)) {
      setVisited((prev) => (prev.has(active) ? prev : new Set([...prev, active])));
    }
  }, [active]);

  const dataReady = isCompeteDataReady(loadStatus, state);
  function notices() {
    if (hideTabs) return null;
    return (
      <>
        {loadStatus === "failed" ? (
          <p className="phone-guest">
            Could not load the account copy. This screen is read-only.{" "}
            <button type="button" className="fb-btn-ghost" onClick={retryLoad}>
              Retry
            </button>
          </p>
        ) : null}
        {!loading && !user ? (
          <p className="phone-guest">
            Browsing as a guest. <Link href="/signup">Create account</Link> ·{" "}
            <Link href="/login">Sign in</Link>
          </p>
        ) : null}
      </>
    );
  }

  function panel(body: ReactNode) {
    return (
      <ScrollArea.Root className="phone-scroll" type="scroll">
        <ScrollArea.Viewport>
          <div
            className={hideTabs ? "phone-main phone-main-solo" : "phone-main"}
          >
            {notices()}
            {body}
          </div>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar orientation="vertical">
          <ScrollArea.Thumb />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    );
  }

  useEffect(() => {
    if (matched && matched === intent) setIntent(null);
  }, [path, matched, intent]);

  function goTab(tabId: ShellTabId) {
    if (tabId === active) return;
    bottomNavigation.current = true;
    setAnimateDestination(false);
    setIntent(tabId);
    const href = SHELL_TABS.find((t) => t.id === tabId)?.href;
    if (!href) return;
    void playCue("selection");
    router.push(webProductPath(href));
  }

  function navigateDebugTarget(href: string, tabId: ShellTabId) {
    setVisited((prev) => (prev.has(tabId) ? prev : new Set([...prev, tabId])));
    if (tabId !== active) {
      setIntent(tabId);
    }
    router.push(webProductPath(href));
  }

  const accountLoadingBody = panel(
    <p
      className="fb-copy phone-account-loading"
      style={{ margin: "48px auto", textAlign: "center", maxWidth: "28ch" }}
      role="status"
    >
      Syncing your account…
    </p>,
  );

  return (
    <ApplicationBootGate key={accountKey} ready={dataReady && !loading} skip={!loading && !user}
      splash={<div role="status" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "var(--paper, #f8f9f6)" }}>
        Loading your account…
      </div>}>
    <ShellBootReadiness />
    {!hideTabs && state && (!user || state.onboardingCompleted) && <Suspense fallback={null}><WeekReveal
      key={user?.id ?? "guest"}
      state={state}
      ready={loadStatus === "ready" || loadStatus === "local"}
      onDismiss={(revealIds) => dispatch({ type: "acknowledge-reveal", revealIds })}
    /></Suspense>}
    <div className="phone-frame">
      <div className="phone-shell">
        {!onAthlete && productPath !== "/week" && !progressDetail && active === "today" && <header className="focus-shell-header">
          <div className="focus-shell-identity">
            <Link
              href={webProductPath("/athlete")}
              className={`focus-shell-profile${onAthlete ? " is-selected" : ""}`}
              aria-label="Open athlete settings"
              aria-current={onAthlete ? "page" : undefined}
            >
              <RankAvatar
                rank={effectiveRankSymbol(state)}
                src={state?.avatarUrl}
                name={state?.name ?? "Athlete"}
                size={36}
                fallback={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: "var(--muted)" }}>
                  <path d={APP_ICON_PATHS.person} fill="currentColor" stroke="none" />
                </svg>}
              />
            </Link>
            <div className="club-header-effort"><EffortRail compact /></div>
            {streak && <span className={`club-week-streak${streak.active ? " is-active" : ""}`} aria-label={`${streak.count} week activity streak${streak.active ? "" : ", inactive this week"}`}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={APP_ICON_PATHS[streak.active ? "flameFilled" : "flame"]} fill="currentColor" /></svg><b>{streak.count}</b></span>}
          </div>
          {canAccessDebugMenu(process.env.NODE_ENV === "development", user) && <DebugEventMenu activeTab={active} onNavigate={navigateDebugTarget} />}
        </header>}
        {!dataReady ? (
          accountLoadingBody
        ) : onAthlete ? (
          panel(<motion.div key={accountKey} initial={reduce ? false : { x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: reduce ? 0 : 0.26 }}><AthletePage /></motion.div>)
        ) : matched && !progressDetail ? (
          <div className="phone-panels">
            {SHELL_TABS.map((tab) => {
              const on = active === tab.id;
              return (
                <div
                  key={`${accountKey}:${tab.id}`}
                  className={on ? `phone-panel is-active${animateDestination ? " is-route-entering" : ""}` : "phone-panel"}
                  inert={!on}
                  aria-hidden={!on}
                >
                  {visited.has(tab.id)
                    ? panel(<>{renderTab(tab.id, accountKey, on, () => goTab(competeOrigin.current))}</>)
                    : null}
                </div>
              );
            })}
          </div>
        ) : (
          panel(<motion.div key={path} initial={reduce ? false : { x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: reduce ? 0 : 0.26 }}>{children}</motion.div>)
        )}
        {hideTabs || onAthlete || path === "/week" || progressDetail ? null : (
          <nav className="phone-tabs" aria-label="Primary">
              {SHELL_TABS.map((tab) => {
                const on = active === tab.id;
                return (
                    <Link
                      key={`${accountKey}:${tab.id}`}
                      aria-current={on ? "page" : undefined}
                      href={webProductPath(tab.href)}
                      className="phone-tab"
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        goTab(tab.id);
                      }}
                    >
                      {on ? (
                        <motion.span
                          layoutId="shell-tab"
                          className="phone-pill"
                          transition={
                            reduce
                              ? { duration: 0 }
                              : { type: "spring", bounce: 0.18, duration: 0.35 }
                          }
                        />
                      ) : null}
                      <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        style={{ position: "relative", zIndex: 1 }}
                      >
                        <path
                          d={APP_ICON_PATHS[({ today: "home", arena: "compete", you: "progress", field: "crew" } as const)[tab.id]]}
                          fill="currentColor"
                          stroke="none"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>{tab.label}</span>
                    </Link>
                );
              })}
          </nav>
        )}
      </div>
    </div>
    </ApplicationBootGate>
  );
}
