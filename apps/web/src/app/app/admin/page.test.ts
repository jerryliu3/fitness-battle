import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { freshState, type CompeteState } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  useCompete: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  user: { id: "account-id", email: "alice@example.com", mode: "supabase" },
}));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mock.replace }) }));
vi.mock("@/components/auth-context", () => ({ useAuth: () => ({ user: mock.user, loading: false }) }));
vi.mock("@/components/compete-context", () => ({ useCompete: mock.useCompete }));
vi.mock("@/features/you/admin-shell", () => ({
  AdminShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/features/you/admin-scenario-controls", () => ({ AdminScenarioControls: () => null }));
vi.mock("@/features/you/admin-field-controls", () => ({ AdminFieldControls: () => null }));
vi.mock("@/features/split/components/week-reveal", () => ({ WeekReveal: () => null }));

import AdminLab from "./legacy/page";
import { WeekReveal } from "@/features/split/components/week-reveal";

let renderer: ReactTestRenderer;
let account: CompeteState;
const fetcher = vi.fn();
const button = (label: string) => renderer.root.findAllByType("button").find(row => row.children.join("") === label)!;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetcher);
  account = freshState();
  mock.useCompete.mockReturnValue({ state: account, refresh: mock.refresh });
  await act(async () => { renderer = create(createElement(AdminLab)); });
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  vi.unstubAllGlobals();
});

it("copies the current account and runs sandbox controls without mutating or saving the live account", async () => {
  const original = structuredClone(account);
  for (const label of ["Copy current account", "Join running", "Add 5 km session", "Advance one day", "Close round & show results"]) {
    await act(async () => button(label).props.onClick());
  }

  const preview = renderer.root.findByType(WeekReveal);
  expect(preview.props.preview).toBe(true);
  expect(preview.props.state).not.toBe(account);
  expect(preview.props.state.activities.length).toBeGreaterThan(original.activities.length);
  expect(account).toEqual(original);
  expect(fetcher).not.toHaveBeenCalled();
  expect(mock.refresh).not.toHaveBeenCalled();

  await act(async () => button("Reset sandbox").props.onClick());
  expect(renderer.root.findAllByType(WeekReveal)).toHaveLength(0);
  const rounds = JSON.parse(renderer.root.findByType("pre").children.join(""));
  expect(rounds).toEqual({ enrollments: original.enrollments, results: original.periodResults });
  expect(fetcher).not.toHaveBeenCalled();
});
