/** Where an account stands relative to auth + compete hydration (mobile session layer). */
export type AccountPhase =
  | { kind: "auth-loading" }
  | { kind: "signed-out" }
  | { kind: "hydrating"; userId: string }
  | { kind: "needs-onboarding"; userId: string }
  | { kind: "ready"; userId: string }
  | { kind: "error"; userId: string; message: string };

export type AuthIntent = "sign-in" | "sign-up";

export type GuestIntroRouting = {
  introCompleted: boolean;
  matchesEmail: boolean;
};