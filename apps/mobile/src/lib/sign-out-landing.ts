import { router } from "expo-router";

/** Guest onboarding globe — default signed-out product entry (see `apps/mobile/app/index.tsx`). */
export const SIGNED_OUT_LANDING_PATH = "/welcome" as const;

export async function signOutToLanding(signOut: () => Promise<void>) {
  // Clear session before routing: `/welcome` redirects signed-in users with onboarding back to Home.
  await signOut();
  router.replace(SIGNED_OUT_LANDING_PATH);
}