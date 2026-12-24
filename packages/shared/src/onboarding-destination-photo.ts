export type OnboardingDestinationPhoto = {
  provider: "unsplash";
  imageUrl: string;
  blurHash: string | null;
  color: string | null;
  photographerName: string;
  photographerUrl: string;
  sourceUrl: string;
};

const ALLOWED_UNSPLASH_IMAGE_HOSTS = new Set(["images.unsplash.com"]);
const ALLOWED_UNSPLASH_SITE_HOSTS = new Set(["unsplash.com", "www.unsplash.com"]);

function isAllowedHttpsUrl(raw: unknown, allowedHosts: Set<string>): raw is string {
  if (typeof raw !== "string" || !raw.trim()) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && allowedHosts.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Validates bundled or API-derived Unsplash destination photo metadata. */
export function parseOnboardingDestinationPhoto(raw: unknown): OnboardingDestinationPhoto | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.provider !== "unsplash") return null;
  if (!isAllowedHttpsUrl(r.imageUrl, ALLOWED_UNSPLASH_IMAGE_HOSTS)) return null;
  if (!isAllowedHttpsUrl(r.photographerUrl, ALLOWED_UNSPLASH_SITE_HOSTS)) return null;
  if (!isAllowedHttpsUrl(r.sourceUrl, ALLOWED_UNSPLASH_SITE_HOSTS)) return null;
  const photographerName = typeof r.photographerName === "string" ? r.photographerName.trim().slice(0, 120) : "";
  if (!photographerName) return null;
  return {
    provider: "unsplash",
    imageUrl: r.imageUrl,
    blurHash: typeof r.blurHash === "string" && r.blurHash.length <= 120 ? r.blurHash : null,
    color: typeof r.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(r.color) ? r.color : null,
    photographerName,
    photographerUrl: r.photographerUrl,
    sourceUrl: r.sourceUrl,
  };
}