import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vitest";
import { freshState } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  setItem: vi.fn(),
  removeItem: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  signIn: vi.fn(async () => ({})),
  signUp: vi.fn(async (): Promise<{ error?: string; needsEmailConfirm?: boolean }> => ({})),
  next: "",
  preview: true,
  user: { id: "existing", email: "owner@example.com", displayName: "Owner" } as { id: string; email: string; displayName: string } | null,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(`${mock.preview ? "preview=1" : ""}${mock.next ? `&next=${encodeURIComponent(mock.next)}` : ""}`),
  useRouter: () => ({ push: mock.push, replace: mock.replace }),
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/components/auth-context", () => ({
  useAuth: () => ({ user: mock.user, loading: false, offlineMode: true, signIn: mock.signIn, signUp: mock.signUp }),
}));
const state = freshState();
vi.mock("@/components/compete-context", () => ({ useCompete: () => ({ state }) }));
vi.mock("@/ui/section", () => ({ AppHeading: "h1", AppParagraph: "p", AppText: "span" }));
vi.mock("@/ui/back-button", () => ({ BackButton: "BackButton" }));
vi.mock("@/components/social-auth-buttons", () => ({ SocialAuthButtons: "SocialAuthButtons" }));
vi.mock("./onboarding-athlete", () => ({ OnboardingAthlete: "OnboardingAthlete" }));
vi.mock("./onboarding-globe-stage", () => ({ OnboardingGlobeStage: "OnboardingGlobeStage" }));
vi.mock("./onboarding-overtake", () => ({ OnboardingOvertake: "OnboardingOvertake" }));

import Welcome from "@/app/app/welcome/page";

beforeEach(() => {
  vi.clearAllMocks();
  mock.next = "";
  mock.preview = true;
  mock.user = { id: "existing", email: "owner@example.com", displayName: "Owner" };
  mock.signUp.mockResolvedValue({});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: mock.setItem, removeItem: mock.removeItem });
});

const buttonText = (node: ReactTestRenderer["root"]) =>
  typeof node.props.children === "string"
    ? node.props.children
    : Array.isArray(node.props.children)
      ? node.props.children.join("")
      : "";

it("walks Screens 1–5 in preview mode without writing storage or calling signUp", async () => {
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Welcome)); });

  const globeStage = () => r.root.findByType("OnboardingGlobeStage" as never);
  expect(globeStage().props.stage).toBe(0);
  expect(globeStage().props.loginHref).toBe("/login?from=onboarding&preview=1");

  // Transition Screen 0 -> Screen 1, focus vs toggle multi-select, and continue
  await act(async () => globeStage().props.onStageChange(1));
  expect(globeStage().props.stage).toBe(1);
  await act(async () => globeStage().props.onSelectSport("walking"));
  expect(globeStage().props.selectedSports).toEqual([]);
  await act(async () => globeStage().props.onToggleSport("cycling"));
  await act(async () => globeStage().props.onToggleSport("running"));
  expect(globeStage().props.selectedSports).toEqual(["cycling", "running"]);
  await act(async () => globeStage().props.onToggleSport("running"));
  expect(globeStage().props.selectedSport).toBe("cycling");
  await act(async () => globeStage().props.onContinue());

  // Screen 2: Weekly Target renders non-scoring profile copy and blank card (no score/rank/avatar) until Continue
  const section = r.root.findByType("section");
  expect(section.props["data-step"]).toBe("rhythm");
  expect(r.root.findByType("h1").props.children).toBe("Your weekly target");
  const subtitle = String(r.root.findByType("p").props.children);
  expect(subtitle).toContain("profile");
  expect(subtitle).not.toMatch(/Effort Score|watch/i);
  expect(r.root.findByType("OnboardingAthlete" as never).props.step).toBe("rhythm");
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.score).toBeNull();
  const dedicatedBtn = r.root.findAllByType("button").find((b) => b.props.className === "onboarding-rhythm-card" && b.findAll((n) => n.children.includes("5–6 sessions / week")).length > 0)!;
  await act(async () => dedicatedBtn.props.onClick());
  await act(async () => r.root.findAllByType("button").find((b) => buttonText(b) === "Continue")!.props.onClick());

  // Screen 3: Race Look fills in preview Effort Score
  await new Promise((res) => setTimeout(res, 130));
  expect(r.root.findByType("OnboardingAthlete" as never).props.step).toBe("look");
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.score).toBe(2500);
  await act(async () => r.root.findAllByType("button").find((b) => buttonText(b) === "Continue")!.props.onClick());

  // Screen 4: Interactive Overtake
  const overtake = r.root.findByType("OnboardingOvertake" as never);
  expect(overtake.props.initialCompleted).toBe(false);
  await act(async () => overtake.props.onOvertakeCountChange(1));
  await new Promise((res) => setTimeout(res, 130));
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.score).toBe(2545);
  await act(async () => overtake.props.onComplete());

  // Screen 5: Account form in preview shows selected events recap + countdown and routes to onboarding preview
  const recap = r.root.findAllByType("div").find((d) => d.props["aria-label"] === "Selected events");
  expect(recap).toBeTruthy();
  expect(r.root.findAllByType("span").some((s) => s.props.className === "onboarding-account-countdown")).toBe(true);
  await act(async () => r.root.findByType("form").props.onSubmit({ preventDefault: vi.fn() }));
  expect(mock.push).toHaveBeenCalledWith("/app/onboarding?preview=1&sport=cycling");
  expect(mock.signUp).not.toHaveBeenCalled();
  expect(mock.setItem).not.toHaveBeenCalled();
  await act(async () => r.unmount());
});

it("shows email confirmation inline after signup and preserves invitation", async () => {
  mock.preview = false;
  mock.user = null;
  mock.next = "/app/arena?invite=crew";
  mock.signUp.mockResolvedValue({ needsEmailConfirm: true });
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Welcome)); });

  expect(r.root.findByType("OnboardingGlobeStage" as never).props.loginHref).toContain("next=%2Fapp%2Farena%3Finvite%3Dcrew");
  await act(async () => r.root.findByType("OnboardingGlobeStage" as never).props.onStageChange(1));
  await act(async () => r.root.findByType("OnboardingGlobeStage" as never).props.onToggleSport("running"));
  await act(async () => r.root.findByType("OnboardingGlobeStage" as never).props.onContinue());
  await act(async () => r.root.findAllByType("button").find((b) => buttonText(b) === "Continue")!.props.onClick());
  await act(async () => r.root.findAllByType("button").find((b) => buttonText(b) === "Continue")!.props.onClick());
  await act(async () => r.root.findByType("OnboardingOvertake" as never).props.onComplete());

  await act(async () => r.root.findAllByType("input")[0].props.onChange({ target: { value: "taylor@example.com" } }));
  await act(async () => r.root.findAllByType("input")[1].props.onChange({ target: { value: "password" } }));
  await act(async () => r.root.findByType("form").props.onSubmit({ preventDefault: vi.fn() }));

  expect(mock.signUp).toHaveBeenCalledWith({ email: "taylor@example.com", password: "password", displayName: "taylor" });
  expect(mock.setItem.mock.calls.some(([, raw]) => String(raw).includes('"introCompleted":true'))).toBe(true);
  expect(r.root.findAllByType("p").some((n) => n.props.role === "status")).toBe(true);
  await act(async () => r.unmount());
});
