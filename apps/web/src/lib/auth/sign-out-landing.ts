import { webProductPath } from "@fitness-battle/shared";

/** Guest onboarding entry when signed out of the product shell (`/app/page.tsx`). */
export const SIGNED_OUT_APP_LANDING_PATH = webProductPath("/welcome");

export async function signOutToAppLanding(
  signOut: () => Promise<void>,
  replace: (path: string) => void,
) {
  await signOut();
  replace(SIGNED_OUT_APP_LANDING_PATH);
}