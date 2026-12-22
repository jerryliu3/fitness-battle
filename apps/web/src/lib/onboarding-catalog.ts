import {
  bundledOnboardingCatalog,
  onboardingCityPhotoQuery,
  onboardingWorldCircuitForSport,
  SPORTS,
  WEEKLY_RACE_ROUTE_PINS,
  type OnboardingCatalogResponse,
  type OnboardingDestinationPhoto,
} from "@fitness-battle/shared";
import { fetchLiveWeeklyRaceRoutePins } from "./onboarding-route-pins";
import { serverEnv } from "./env";

const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const UNSPLASH_API_HOST = "api.unsplash.com";
const UNSPLASH_IMAGE_HOST = "images.unsplash.com";
const UNSPLASH_SITE_HOSTS = new Set(["unsplash.com", "www.unsplash.com"]);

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

function appendUnsplashUtm(rawUrl: unknown, fallback = "https://unsplash.com"): string {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return `${fallback}?utm_source=overtaek&utm_medium=referral`;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || !UNSPLASH_SITE_HOSTS.has(parsed.hostname.toLowerCase())) {
      return `${fallback}?utm_source=overtaek&utm_medium=referral`;
    }
    parsed.searchParams.set("utm_source", "overtaek");
    parsed.searchParams.set("utm_medium", "referral");
    return parsed.toString();
  } catch {
    return `${fallback}?utm_source=overtaek&utm_medium=referral`;
  }
}

function buildUnsplashImageUrl(urls: { raw?: unknown; regular?: unknown } | undefined): string | null {
  const candidate = typeof urls?.raw === "string" && urls.raw ? urls.raw : urls?.regular;
  if (typeof candidate !== "string" || !candidate.trim()) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== UNSPLASH_IMAGE_HOST) return null;
    if (typeof urls?.raw === "string" && candidate === urls.raw) {
      parsed.searchParams.set("w", "900");
      parsed.searchParams.set("fit", "crop");
      parsed.searchParams.set("auto", "format");
      parsed.searchParams.set("q", "80");
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isAllowedUnsplashApiUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && parsed.hostname.toLowerCase() === UNSPLASH_API_HOST;
  } catch {
    return false;
  }
}

type UnsplashSearchResult = {
  color?: unknown;
  blur_hash?: unknown;
  urls?: { raw?: unknown; regular?: unknown };
  links?: { html?: unknown; download_location?: unknown };
  user?: { name?: unknown; links?: { html?: unknown } };
};

async function fetchUnsplashCityPhoto(
  query: string,
  accessKey: string,
  fetchImpl: typeof fetch,
): Promise<{ photo: OnboardingDestinationPhoto | null; transientError: boolean }> {
  const headers = {
    Authorization: `Client-ID ${accessKey}`,
    "Accept-Version": "v1",
  };
  try {
    const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&orientation=landscape&per_page=3&content_filter=high`;
    const response = await fetchImpl(url, { headers });
    if (!response.ok) {
      return { photo: null, transientError: response.status >= 500 || response.status === 429 };
    }
    const body = (await response.json()) as { results?: UnsplashSearchResult[] };
    const first = Array.isArray(body?.results) ? body.results[0] : undefined;
    if (!first) return { photo: null, transientError: false };

    const imageUrl = buildUnsplashImageUrl(first.urls);
    const photographerName = typeof first.user?.name === "string" ? first.user.name.trim() : "";
    if (!imageUrl || !photographerName) return { photo: null, transientError: false };

    if (isAllowedUnsplashApiUrl(first.links?.download_location)) {
      void Promise.resolve(fetchImpl(first.links.download_location, { headers })).catch(() => {});
    }

    return {
      photo: {
        provider: "unsplash",
        imageUrl,
        blurHash: typeof first.blur_hash === "string" && first.blur_hash ? first.blur_hash : null,
        color: typeof first.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(first.color) ? first.color : null,
        photographerName,
        photographerUrl: appendUnsplashUtm(first.user?.links?.html),
        sourceUrl: appendUnsplashUtm(first.links?.html),
      },
      transientError: false,
    };
  } catch {
    return { photo: null, transientError: true };
  }
}

async function resolveCatalog(
  base: OnboardingCatalogResponse,
  accessKey: string,
  fetchImpl: typeof fetch,
): Promise<{ catalog: OnboardingCatalogResponse; transientError: boolean }> {
  const uniqueQueries = new Map<string, Promise<{ photo: OnboardingDestinationPhoto | null; transientError: boolean }>>();
  for (const event of base.events) {
    const query = onboardingCityPhotoQuery(event.city, event.location);
    if (!uniqueQueries.has(query)) {
      uniqueQueries.set(query, fetchUnsplashCityPhoto(query, accessKey, fetchImpl));
    }
  }

  let transientError = false;
  const resolvedPhotos = new Map<string, OnboardingDestinationPhoto | null>();
  await Promise.all(
    Array.from(uniqueQueries.entries()).map(async ([query, promise]) => {
      const result = await promise;
      if (result.transientError) transientError = true;
      resolvedPhotos.set(query, result.photo);
    }),
  );

  return {
    transientError,
    catalog: {
      ...base,
      photoProviderConfigured: true,
      events: base.events.map((event) => ({
        ...event,
        photo: resolvedPhotos.get(onboardingCityPhotoQuery(event.city, event.location)) ?? null,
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
  if (!accessKey) return base;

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

  const work = resolveCatalog(base, accessKey, fetchImpl).then(({ catalog, transientError }) => {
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
