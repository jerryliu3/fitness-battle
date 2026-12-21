"use client";

import { useEffect, useState } from "react";
import {
  bundledOnboardingCatalog,
  parseOnboardingCatalogResponse,
  type OnboardingCatalogResponse,
} from "@fitness-battle/shared";

let cachedCatalog: OnboardingCatalogResponse | null = null;
let inFlight: Promise<OnboardingCatalogResponse | null> | null = null;

async function fetchOnboardingCatalog(): Promise<OnboardingCatalogResponse | null> {
  const fallback = bundledOnboardingCatalog();
  if (cachedCatalog && cachedCatalog.weekId === fallback.weekId) return cachedCatalog;
  if (inFlight) return inFlight;

  const work = (async () => {
    try {
      const response = await fetch("/api/onboarding/catalog");
      if (!response.ok) return null;
      const parsed = parseOnboardingCatalogResponse(await response.json());
      if (!parsed) return null;
      cachedCatalog = parsed;
      return parsed;
    } catch {
      return null;
    } finally {
      inFlight = null;
    }
  })();

  inFlight = work;
  return work;
}

export function useOnboardingCatalog(): OnboardingCatalogResponse {
  const [catalog, setCatalog] = useState<OnboardingCatalogResponse>(() => {
    const fallback = bundledOnboardingCatalog();
    return cachedCatalog && cachedCatalog.weekId === fallback.weekId ? cachedCatalog : fallback;
  });

  useEffect(() => {
    let active = true;
    void fetchOnboardingCatalog().then((loaded) => {
      if (active && loaded) setCatalog(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  return catalog;
}
