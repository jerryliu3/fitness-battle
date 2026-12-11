"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getAppColors, resolveColorMode, type AppearancePreference } from "@fitness-battle/shared";
import { APPEARANCE_COOKIE, appearanceVariables, parseAppearance } from "./app-colors";

const AppearanceContext = createContext<{ preference: AppearancePreference; setPreference: (value: AppearancePreference) => void }>({preference:"system",setPreference(){}});

function readAppearanceCookie(): AppearancePreference | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${APPEARANCE_COOKIE}=`));
  if (!match) return null;
  return parseAppearance(decodeURIComponent(match.slice(APPEARANCE_COOKIE.length + 1)));
}

export function AppearanceProvider({ initialAppearance, children }: { initialAppearance?: string | null; children: ReactNode }) {
  const [preference,setPreference] = useState<AppearancePreference>(()=>parseAppearance(initialAppearance));
  useEffect(() => {
    if (initialAppearance != null) return;
    const saved = readAppearanceCookie();
    if (saved && saved !== preference) setPreference(saved);
  }, [initialAppearance]);
  useEffect(()=>{
    const root=document.documentElement;
    root.dataset.appearance=preference;
    const variables=appearanceVariables(preference);
    for(const [key,value] of Object.entries(variables)) if(key.startsWith("--")) root.style.setProperty(key,String(value));
    root.style.colorScheme=preference==="system"?"light dark":preference;
    document.cookie=`${APPEARANCE_COOKIE}=${preference}; Path=/; Max-Age=31536000; SameSite=Lax`;
    const media=window.matchMedia("(prefers-color-scheme: dark)");
    const updateMeta=()=>{const mode=resolveColorMode(preference,media.matches?"dark":"light");document.querySelector('meta[name="theme-color"]')?.setAttribute("content",getAppColors(mode).surfaceCanvas);};
    updateMeta();media.addEventListener("change",updateMeta);return()=>media.removeEventListener("change",updateMeta);
  },[preference]);
  return <AppearanceContext.Provider value={{preference,setPreference}}>{children}</AppearanceContext.Provider>;
}
export function useAppearance() { return useContext(AppearanceContext); }

export function useAppearanceMode() {
  const { preference } = useAppearance();
  const [systemDark, setSystemDark] = useState(false);
  const [domAppearance, setDomAppearance] = useState<AppearancePreference | null>(null);
  useEffect(() => {
    const media =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    const syncDom = () => {
      if (typeof document === "undefined") return;
      const ds = document.documentElement?.dataset?.appearance;
      setDomAppearance(ds === "dark" || ds === "light" || ds === "system" ? ds : null);
    };
    const update = () => setSystemDark(Boolean(media?.matches));
    syncDom();
    update();
    const obs =
      typeof MutationObserver !== "undefined" && typeof document !== "undefined"
        ? new MutationObserver(syncDom)
        : null;
    if (obs && document.documentElement) {
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });
    }
    media?.addEventListener("change", update);
    return () => {
      obs?.disconnect();
      media?.removeEventListener("change", update);
    };
  }, []);
  const effectivePreference = domAppearance ?? preference;
  return resolveColorMode(effectivePreference, systemDark ? "dark" : "light");
}


/** Reusable control for screens adopting the appearance contract. */
export function AppearanceControl() {
  const { preference, setPreference } = useAppearance();
  return <div className="club-preference-row"><strong>Appearance</strong>
    <div className="focus-segments" role="group" aria-label="Appearance">
      {(["system", "light", "dark"] as const).map(value => <button key={value} type="button"
        aria-pressed={preference === value} onClick={() => setPreference(value)}>
        {value === "system" ? "System" : value === "light" ? "Light" : "Dark"}
      </button>)}
    </div>
  </div>;
}
