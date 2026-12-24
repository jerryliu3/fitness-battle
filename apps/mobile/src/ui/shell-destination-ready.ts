import type { AccountPhase } from "@fitness-battle/shared";

/** Whether the launch splash can reveal the shell for the current account phase. */
export function isShellDestinationReady(
  phase: AccountPhase,
  hasCompeteState: boolean,
  hasMark: (stage: string) => boolean,
): boolean {
  if (phase.kind === "auth-loading") return false;
  if (phase.kind === "signed-out" || phase.kind === "needs-onboarding") {
    return hasMark("welcome-settled") || hasMark("onboarding-ready");
  }
  if (phase.kind === "ready") {
    return hasCompeteState && hasMark("home-laid-out");
  }
  if (phase.kind === "hydrating" || phase.kind === "error") return false;
  return true;
}