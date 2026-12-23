"use client";

import { createContext, useLayoutEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { isAdminPath } from "@/lib/auth/admin-access";
import { useAuth } from "@/components/auth-context";
import { BootLoadingContext, useBootRequests } from "./boot-readiness";
import { SplitRevealSplash } from "./split-reveal-splash";

export const LaunchCoverContext = createContext(false);

const REVEALED = "overtaek:launch-revealed";

export function LaunchReveal({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "";
  const { loading } = useAuth();
  const { pending, report } = useBootRequests();
  const [finished, setFinished] = useState(false);
  const product = !isAdminPath(path) && /^\/app(?:\/|$)/.test(path) && !/^\/app\/(?:pace|standings)(?:\/|$)/.test(path);
  const covering = !finished && (product || path === "/login" || path === "/signup");

  useLayoutEffect(() => {
    try {
      if (sessionStorage.getItem(REVEALED)) setFinished(true);
    } catch { /* The mounted app still tracks this launch. */ }
  }, []);

  function finish() {
    try { sessionStorage.setItem(REVEALED, "1"); } catch { /* Storage can be disabled. */ }
    setFinished(true);
  }

  return <BootLoadingContext.Provider value={report}>
    <LaunchCoverContext.Provider value={covering}>
      <div inert={covering} style={{ display: "contents" }}>{children}</div>
    </LaunchCoverContext.Provider>
    {covering && <div style={{ position: "fixed", inset: 0, zIndex: 10001 }}>
      <SplitRevealSplash ready={!loading && !pending} onComplete={finish} />
    </div>}
  </BootLoadingContext.Provider>;
}
