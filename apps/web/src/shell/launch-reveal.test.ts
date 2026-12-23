import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useBootLoading } from "./boot-readiness";
import { LaunchReveal } from "./launch-reveal";

const mock = vi.hoisted(() => ({
  path: "/login",
  loading: true,
  ready: false,
  finish: () => {},
}));
vi.mock("next/navigation", () => ({ usePathname: () => mock.path }));
vi.mock("@/components/auth-context", () => ({ useAuth: () => ({ loading: mock.loading }) }));
vi.mock("./split-reveal-splash", () => ({
  SplitRevealSplash: ({ ready, onComplete }: { ready: boolean; onComplete: () => void }) => {
    mock.ready = ready;
    mock.finish = onComplete;
    return createElement("splash");
  },
}));

let renderer: ReactTestRenderer;
const storage = new Map<string, string>();
const covered = () => renderer.root.findAll(node => (node.type as unknown) === "splash").length > 0;
function Destination({ pending }: { pending: boolean }) {
  useBootLoading(pending);
  return createElement("main");
}
function tree(pending = false) {
  return createElement(LaunchReveal, { children: createElement(Destination, { pending }) });
}

beforeEach(() => {
  mock.path = "/login";
  mock.loading = true;
  storage.clear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  vi.unstubAllGlobals();
});

it("plays before sign-in, then skips the branded reveal on app navigation and auth redirects", async () => {
  await act(async () => { renderer = create(tree()); });
  expect(covered()).toBe(true);
  expect(mock.ready).toBe(false);
  mock.loading = false;
  await act(async () => renderer.update(tree()));
  expect(mock.ready).toBe(true);
  await act(async () => mock.finish());
  expect(covered()).toBe(false);
  mock.path = "/app/today";
  await act(async () => renderer.update(tree(true)));
  expect(covered()).toBe(false);
  await act(async () => renderer.unmount());
  await act(async () => { renderer = create(tree()); });
  expect(covered()).toBe(false);
});

it("waits for a directly opened app destination before releasing the launch", async () => {
  mock.path = "/app/today";
  mock.loading = false;
  await act(async () => { renderer = create(tree(true)); });
  expect(covered()).toBe(true);
  expect(mock.ready).toBe(false);
  await act(async () => renderer.update(tree(false)));
  expect(mock.ready).toBe(true);
});

it("does not block direct admin links with the consumer launch reveal", async () => {
  mock.path = "/app/admin/routes";
  await act(async () => { renderer = create(tree(true)); });
  expect(covered()).toBe(false);
});
