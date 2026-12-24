import {
  bundledOnboardingCityPhoto,
  bundledOnboardingCityPhotosConfigured,
  bundledOnboardingCatalog,
  onboardingCityPhotoKey,
  onboardingCityPhotoQueries,
  onboardingWorldCircuitForSport,
  searchOnboardingCityPhotoOnUnsplash,
  SPORTS,
  WEEKLY_RACE_ROUTE_PINS,
  type OnboardingCatalogResponse,
  type OnboardingDestinationPhoto,
} from "@fitness-battle/shared";
import { fetchLiveWeeklyRaceRoutePins } from "./onboarding-route-pins";
import { serverEnv } from "./env";

const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

type CacheEntry = {
  expiresAt: number;
  catalog: OnboardingCatalogResponse;
};

const weekCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<OnboardingCatalogResponse>>();

export function clearOnboardingCatalogCache(): void {
  weekCache.clear();
  inFlight.clear();
}

async function resolveCatalogPhotos(
  base: OnboardingCatalogResponse,
  accessKey: string,
  fetchImpl: typeof fetch,
): Promise<{ catalog: OnboardingCatalogResponse; transientError: boolean }> {
  const keys = new Map<string, { city: string; location: string }>();
  for (const event of base.events) {
    const key = onboardingCityPhotoKey(event.city, event.location);
    if (!keys.has(key)) {
      keys.set(key, { city: event.city, location: event.location });
    }
  }

  let transientError = false;
  const resolvedPhotos = new Map<string, OnboardingDestinationPhoto | null>();

  await Promise.all(
    Array.from(keys.entries()).map(async ([key, { city, location }]) => {
      const bundled = bundledOnboardingCityPhoto(city, location);
      if (bundled) {
        resolvedPhotos.set(key, bundled);
        return;
      }
      if (!accessKey) {
        resolvedPhotos.set(key, null);
        return;
      }
      const result = await searchOnboardingCityPhotoOnUnsplash(
        onboardingCityPhotoQueries(city, location),
        accessKey,
        fetchImpl,
      );
      if (result.transientError) transientError = true;
      resolvedPhotos.set(key, result.photo);
    }),
  );

  const photoProviderConfigured = bundledOnboardingCityPhotosConfigured() || Boolean(accessKey);

  return {
    transientError,
    catalog: {
      ...base,
      photoProviderConfigured,
      events: base.events.map((event) => ({
        ...event,
        photo: resolvedPhotos.get(onboardingCityPhotoKey(event.city, event.location)) ?? null,
      })),
    },
  };
}

async function onboardingCatalogBase(now: Date): Promise<OnboardingCatalogResponse> {
  const routePins = (await fetchLiveWeeklyRaceRoutePins()) ?? [...WEEKLY_RACE_ROUTE_PINS];
  const weekId = bundledOnboardingCatalog(now).weekId;
  return {
    weekId,
    photoProviderConfigured: false,
    routePins,
    events: SPORTS.map((sport) => {
      const circuit = onboardingWorldCircuitForSport(sport.id, now, routePins);
      return {
        sport: sport.id,
        sportName: sport.name,
        city: circuit.shortLabel,
        location: circuit.location,
        title: circuit.title,
        timeLeftLabel: circuit.timeLeftLabel,
        coordinate: circuit.coordinate,
        photo: null,
      };
    }),
  };
}

export async function getOnboardingCatalog(options?: {
  now?: Date;
  fetchImpl?: typeof fetch;
  accessKey?: string;
}): Promise<OnboardingCatalogResponse> {
  const now = options?.now ?? new Date();
  const base = await onboardingCatalogBase(now);
  const accessKey = (options?.accessKey ?? serverEnv.unsplashAccessKey).trim();
  if (!accessKey && !bundledOnboardingCityPhotosConfigured()) {
    return base;
  }

  const customExecution = options?.fetchImpl !== undefined || options?.accessKey !== undefined;
  const fetchImpl = options?.fetchImpl ?? fetch;

  if (!customExecution) {
    const cached = weekCache.get(base.weekId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.catalog;
    }
    const existingFlight = inFlight.get(base.weekId);
    if (existingFlight) return existingFlight;
  }

  const work = resolveCatalogPhotos(base, accessKey, fetchImpl).then(({ catalog, transientError }) => {
    if (!customExecution && !transientError) {
      weekCache.set(base.weekId, { catalog, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return catalog;
  });

  if (customExecution) return work;

  inFlight.set(base.weekId, work);
  try {
    return await work;
  } finally {
    inFlight.delete(base.weekId);
  }
}