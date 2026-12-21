import { useEffect, useState } from "react";
import { Image } from "react-native";
import {
  bundledOnboardingCatalog,
  parseOnboardingCatalogResponse,
  type OnboardingCatalogResponse,
} from "@fitness-battle/shared";
import { mobileEnv } from "./env";

let cachedCatalog: OnboardingCatalogResponse | null = null;
let inFlight: Promise<OnboardingCatalogResponse | null> | null = null;

async function fetchOnboardingCatalogFromApi(): Promise<OnboardingCatalogResponse | null> {
  const apiUrl = mobileEnv.apiUrl;
  const fallback = bundledOnboardingCatalog();
  if (cachedCatalog && cachedCatalog.weekId === fallback.weekId) return cachedCatalog;
  if (!apiUrl) return null;
  if (inFlight) return inFlight;

  const work = (async () => {
    try {
      const response = await fetch(`${apiUrl}/api/onboarding/catalog`);
      if (!response.ok) return null;
      const parsed = parseOnboardingCatalogResponse(await response.json());
      if (!parsed) return null;
      cachedCatalog = parsed;
      if (typeof Image?.prefetch === "function") {
        for (const event of parsed.events) {
          if (event.photo?.imageUrl) {
            void Image.prefetch(event.photo.imageUrl).catch(() => {});
          }
        }
      }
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
    void fetchOnboardingCatalogFromApi().then((loaded) => {
      if (active && loaded) setCatalog(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  return catalog;
}
