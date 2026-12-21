import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vitest";
import { freshState, GUEST_INTRO_DRAFT_KEY, GUEST_SIGNUP_PENDING_KEY } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  replace: vi.fn(),
  dispatch: vi.fn(),
  refresh: vi.fn(async () => true),
  params: new URLSearchParams(),
  storage: new Map<string, string>(),
  upload: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mock.replace }), useSearchParams: () => mock.params }));
vi.mock("@/components/auth-context", () => ({ useAuth: () => ({ user: { id: "a", email: "taylor@example.com", displayName: "Taylor" }, offlineMode: false }) }));
const state = freshState();
vi.mock("@/components/compete-context", () => ({ useCompete: () => ({ state, loadStatus: "ready", dispatch: mock.dispatch, refresh: mock.refresh }) }));
vi.mock("@/components/auth-gate", () => ({ AuthGate: ({ children }: { children: unknown }) => children }));
vi.mock("@/ui/back-button", () => ({ BackButton: "BackButton" }));
vi.mock("@/ui/sheet", () => ({ Sheet: "Sheet" }));
vi.mock("@/ui/section", () => ({ AppHeading: "h2", AppParagraph: "p", AppText: "span" }));
vi.mock("@/ui/country-combobox", () => ({ CountryCombobox: "Country" }));
vi.mock("@/features/athlete-card/athlete-crest", () => ({ AthleteCrest: "AthleteCrest" }));
vi.mock("@/features/you/portrait-picker", () => ({ PortraitPicker: "PortraitPicker" }));
vi.mock("./onboarding-units", () => ({ OnboardingUnits: "Units" }));
vi.mock("@/features/arena/event-registration", () => ({ EventRegistration: "EventRegistration" }));
vi.mock("@/lib/profile/avatar-upload", () => ({ uploadWebProfileAvatar: mock.upload }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

import Onboarding from "@/app/app/onboarding/page";

beforeEach(() => {
  vi.clearAllMocks();
  mock.storage.clear();
  mock.params = new URLSearchParams();
  Object.assign(state, freshState());
  mock.dispatch.mockImplementation((action) => {
    if (action.type === "opt-in") state.ratings.find((r) => r.sport === action.sport)!.optedIn = true;
  });
  mock.upload.mockResolvedValue("https://example.com/athlete.jpg");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { language: "en-GB" });
  const storage = {
    getItem: (key: string) => mock.storage.get(key) ?? null,
    setItem: (key: string, value: string) => mock.storage.set(key, value),
    removeItem: (key: string) => mock.storage.delete(key),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
});

const button = (r: ReactTestRenderer, label: string) =>
  r.root.findAllByType("button").find((n) => n.props.children === label)!;

it.each([false, true])("walks Screens 6–10: Card Studio -> Wearables -> Calibration -> Alerts -> Wave Pass (preview=%s)", async (preview) => {
  if (preview) mock.params = new URLSearchParams("preview=1");
  else {
    mock.storage.set(GUEST_INTRO_DRAFT_KEY, JSON.stringify({ sport: "walking", name: "Taylor", introCompleted: true }));
    mock.storage.set(GUEST_SIGNUP_PENDING_KEY, "taylor@example.com");
  }
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Onboarding)); });

  // Screen 6: Finish customizing auto-populates country & units from navigator.language (en-GB -> GB, metric)
  expect(r.root.findByType("AthleteCrest" as never).props.model.countryCode).toBe("GB");
  expect(r.root.findByType("Units" as never).props).toMatchObject({ value: "metric" });
  await act(async () => button(r, "Continue").props.onClick());

  // Screen 7: Wearables starts unselected; tapping Continue opens warning dialog
  expect(r.root.findAllByType("AthleteCrest" as never)).toHaveLength(0);
  await act(async () => button(r, "Continue").props.onClick());
  await act(async () => button(r, "Continue anyway").props.onClick());

  // Screen 8: Calibration finishes cleanly and moves to Confirmed Ticket
  await act(async () => new Promise((res) => setTimeout(res, 100)));
  await act(async () => button(r, "Continue").props.onClick());

  // Screen 9: Confirmed Wave Pass -> Continue opens pre-permission notification dialog -> Not now
  const sport = preview ? "running" : "walking";
  const ticket = r.root.findByType("EventRegistration" as never);
  expect(ticket.props).toMatchObject({ event: sport, registered: true, ticketOnly: true, showCourseMap: true, hideTicketAction: true });
  expect(mock.dispatch.mock.calls.some(([a]) => a.type === "complete-onboarding")).toBe(false);

  await act(async () => button(r, "Continue").props.onClick());
  await act(async () => button(r, "Not now").props.onClick());
  if (preview) {
    expect(mock.dispatch).not.toHaveBeenCalled();
    expect(mock.storage.size).toBe(0);
  } else {
    expect(mock.dispatch.mock.calls.filter(([a]) => a.type === "opt-in")).toHaveLength(1);
    expect(mock.dispatch).toHaveBeenCalledWith({ type: "complete-onboarding" });
    expect(mock.storage.has(GUEST_INTRO_DRAFT_KEY)).toBe(false);
  }
  await act(async () => r.unmount());
});

it.each([false, true])("saves the selected photo on Continue and retains it on failure (failure=%s)", async (failure) => {
  state.avatarUrl = "https://example.com/old-avatar.jpg";
  mock.storage.set(GUEST_INTRO_DRAFT_KEY, JSON.stringify({ sport: "walking", name: "Taylor", photo: "data:image/jpeg;base64,/9j/", introCompleted: true }));
  mock.storage.set(GUEST_SIGNUP_PENDING_KEY, "taylor@example.com");
  vi.stubGlobal("fetch", vi.fn(async () => ({ blob: async () => new Blob(["photo"], { type: "image/jpeg" }) })));
  if (failure) mock.upload.mockRejectedValueOnce(new Error("Upload failed"));
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Onboarding)); });

  await act(async () => button(r, "Continue").props.onClick());
  await act(async () => button(r, "Continue").props.onClick());
  await act(async () => button(r, "Continue anyway").props.onClick());
  await act(async () => new Promise((res) => setTimeout(res, 100)));
  await act(async () => button(r, "Continue").props.onClick());
  await act(async () => button(r, "Continue").props.onClick());
  await act(async () => button(r, "Not now").props.onClick());

  expect(mock.upload).toHaveBeenCalledWith(expect.objectContaining({ userId: "a", previousAvatarUrl: state.avatarUrl, requireStorage: true }));
  if (failure) {
    expect(mock.dispatch.mock.calls.some(([action]) => action.type === "complete-onboarding")).toBe(false);
    expect(mock.storage.has(GUEST_INTRO_DRAFT_KEY)).toBe(true);
  } else {
    expect(r.root.findByType("EventRegistration" as never).props.event).toBe("walking");
  }
  await act(async () => r.unmount());
});
