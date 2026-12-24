import type { OnboardingDestinationPhoto } from "./onboarding-destination-photo";

const UNSPLASH_API_HOST = "api.unsplash.com";
const UNSPLASH_IMAGE_HOST = "images.unsplash.com";
const UNSPLASH_SITE_HOSTS = new Set(["unsplash.com", "www.unsplash.com"]);

export type UnsplashSearchPhoto = {
  color?: unknown;
  blur_hash?: unknown;
  urls?: { raw?: unknown; regular?: unknown };
  links?: { html?: unknown; download_location?: unknown };
  user?: { name?: unknown; links?: { html?: unknown } };
};

export function appendUnsplashReferralUtm(rawUrl: unknown, fallback = "https://unsplash.com"): string {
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

export function buildOnboardingUnsplashImageUrl(urls: { raw?: unknown; regular?: unknown } | undefined): string | null {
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

export function onboardingDestinationPhotoFromUnsplashSearch(
  result: UnsplashSearchPhoto,
): OnboardingDestinationPhoto | null {
  const imageUrl = buildOnboardingUnsplashImageUrl(result.urls);
  const photographerName = typeof result.user?.name === "string" ? result.user.name.trim() : "";
  if (!imageUrl || !photographerName) return null;
  return {
    provider: "unsplash",
    imageUrl,
    blurHash: typeof result.blur_hash === "string" && result.blur_hash ? result.blur_hash : null,
    color: typeof result.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(result.color) ? result.color : null,
    photographerName,
    photographerUrl: appendUnsplashReferralUtm(result.user?.links?.html),
    sourceUrl: appendUnsplashReferralUtm(result.links?.html),
  };
}

export async function searchOnboardingCityPhotoOnUnsplash(
  queries: readonly string[],
  accessKey: string,
  fetchImpl: typeof fetch,
  options?: { trackDownload?: boolean },
): Promise<{ photo: OnboardingDestinationPhoto | null; selectedQuery: string | null; transientError: boolean }> {
  const headers = {
    Authorization: `Client-ID ${accessKey}`,
    "Accept-Version": "v1",
  };
  const trackDownload = options?.trackDownload !== false;
  let transientError = false;

  for (const query of queries) {
    try {
      const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&orientation=landscape&per_page=3&content_filter=high`;
      const response = await fetchImpl(url, { headers });
      if (!response.ok) {
        if (response.status === 403 || response.status === 429 || response.status >= 500) transientError = true;
        continue;
      }
      const body = (await response.json()) as { results?: UnsplashSearchPhoto[] };
      const first = Array.isArray(body?.results) ? body.results[0] : undefined;
      if (!first) continue;

      const photo = onboardingDestinationPhotoFromUnsplashSearch(first);
      if (!photo) continue;

      if (trackDownload && isAllowedUnsplashApiUrl(first.links?.download_location)) {
        void Promise.resolve(fetchImpl(first.links.download_location, { headers })).catch(() => {});
      }

      return { photo, selectedQuery: query, transientError: false };
    } catch {
      transientError = true;
    }
  }

  return { photo: null, selectedQuery: null, transientError };
}