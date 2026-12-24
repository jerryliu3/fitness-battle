import photosFixture from "../fixtures/onboarding-city-photos.json";
import { onboardingCityPhotoKey } from "./onboarding-city-photo-queries";
import type { OnboardingDestinationPhoto } from "./onboarding-destination-photo";
import { parseOnboardingDestinationPhoto } from "./onboarding-destination-photo";

export type OnboardingCityPhotoFixtureEntry = {
  city: string;
  location: string;
  selectedQuery: string | null;
  photo: OnboardingDestinationPhoto;
};

type OnboardingCityPhotosFixture = {
  generatedAt: string;
  entries: OnboardingCityPhotoFixtureEntry[];
};

function buildBundledCityPhotoMap(): Map<string, OnboardingDestinationPhoto> {
  const map = new Map<string, OnboardingDestinationPhoto>();
  const entries = (photosFixture as OnboardingCityPhotosFixture).entries;
  if (!Array.isArray(entries)) return map;
  for (const entry of entries) {
    if (typeof entry.city !== "string" || typeof entry.location !== "string") continue;
    const photo = parseOnboardingDestinationPhoto(entry.photo);
    if (!photo) continue;
    map.set(onboardingCityPhotoKey(entry.city, entry.location), photo);
  }
  return map;
}

const bundledCityPhotoMap = buildBundledCityPhotoMap();

export const BUNDLED_ONBOARDING_CITY_PHOTO_COUNT = bundledCityPhotoMap.size;

/** Hotlinked Unsplash metadata for a weekly host city, when present in the bundled fixture. */
export function bundledOnboardingCityPhoto(city: string, location: string): OnboardingDestinationPhoto | null {
  return bundledCityPhotoMap.get(onboardingCityPhotoKey(city, location)) ?? null;
}

export function bundledOnboardingCityPhotosConfigured(): boolean {
  return bundledCityPhotoMap.size > 0;
}