import { describe, expect, it } from "vitest";
import {
  BUNDLED_ONBOARDING_CITY_PHOTO_COUNT,
  bundledOnboardingCityPhoto,
  bundledOnboardingCityPhotosConfigured,
} from "./onboarding-city-photos";

describe("bundled onboarding city photos", () => {
  it("exposes Maastricht and other catalog hosts from the fixture", () => {
    expect(bundledOnboardingCityPhotosConfigured()).toBe(true);
    expect(BUNDLED_ONBOARDING_CITY_PHOTO_COUNT).toBeGreaterThanOrEqual(29);
    const maastricht = bundledOnboardingCityPhoto("Maastricht", "Maastricht, Netherlands");
    expect(maastricht?.imageUrl).toContain("images.unsplash.com");
    expect(maastricht?.photographerName).toBe("Giu Vicente");
  });
});