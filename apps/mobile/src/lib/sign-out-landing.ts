import { router } from "expo-router";

/** Guest onboarding globe — default signed-out product entry (see `apps/mobile/app/index.tsx`). */
export const SIGNED_OUT_LANDING_PATH = "/welcome" as const;

export async function signOutToLanding(signOut: () => Promise<void>) {
  await signOut();
  router.replace(SIGNED_OUT_LANDING_PATH);
}