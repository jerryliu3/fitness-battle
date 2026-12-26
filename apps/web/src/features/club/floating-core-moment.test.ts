vi.mock("@/features/course/geographic-course", () => ({ GeographicCourse: "GeographicCourse" }));
vi.mock("@/features/arena/compete-sheet", () => ({
  CompeteSheet: ({ overview, children }: { overview: unknown; children: unknown }) => overview ?? children,
}));
vi.mock("@/components/compete-context", () => ({
  useCompete: () => ({ state: null }),
}));
vi.mock("@/features/course/use-competition-course", () => ({
  useCompetitionCourse: () => ({ course: null, error: "", retry: vi.fn() }),
}));
vi.mock("motion/react", () => ({
  useReducedMotion: () => true,
  AnimatePresence: ({ children }: { children?: unknown }) => children ?? null,
}));

import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { createOnboardingOvertakeMoment } from "@fitness-battle/shared";
import { OvertakeReplay } from "./floating-core-moment";

it("confirms from the embedded footer after completion", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const done = vi.fn();
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      createElement(OvertakeReplay, {
        moment: createOnboardingOvertakeMoment("You", "running"),
        course: { name: "Test", length: 1, coordinates: [[0, 0], [0.01, 0.01]] },
        remaining: 1,
        active: true,
        embedded: true,
        initialCompleted: true,
        onConfirm: done,
      }),
    );
  });
  await act(async () => {
    renderer.root.findAllByType("button").find((node) => node.props.children === "Done")!.props.onClick();
  });
  expect(done).toHaveBeenCalledTimes(1);
  await act(async () => renderer.unmount());
});