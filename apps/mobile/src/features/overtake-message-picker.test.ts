import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompetitionMoment } from "@fitness-battle/shared";

const mocks = vi.hoisted(() => ({
  auth: { user: { id: "u-1" }, accessToken: "tok", offlineMode: false } as {
    user: { id: string } | null;
    accessToken: string | null;
    offlineMode: boolean;
  },
  sendOvertakeMessage: vi.fn(),
  playCue: vi.fn(),
}));

vi.mock("react-native", () => ({
  Pressable: "Pressable",
  StyleSheet: { create: (v: unknown) => v },
  Text: "Text",
  View: "View",
}));
vi.mock("../lib/auth", () => ({ useAuth: () => mocks.auth }));
vi.mock("../lib/messages-api", () => ({ sendOvertakeMessage: mocks.sendOvertakeMessage }));
vi.mock("../lib/haptics", () => ({ playCue: mocks.playCue }));
vi.mock("../theme", () => ({
  useThemeColors: () => ({
    card: "#fff",
    line: "#eee",
    muted: "#666",
    actionSoft: "#fef3c7",
    ink: "#111",
    tennis: "#facc15",
    paper: "#fafafa",
    textOnAction: "#111",
    statusError: "#dc2626",
  }),
}));
vi.mock("../ui/section", () => ({ textStyle: () => ({}) }));

import { OvertakeMessagePicker } from "./overtake-message-picker";

function makeMoment(overrides: Partial<CompetitionMoment> = {}): CompetitionMoment {
  return {
    id: "overtake:u-1:2026-12-24:running",
    receiptId: "44444444-4444-4444-8444-444444444444",
    fieldId: "33333333-3333-4333-8333-333333333333",
    sport: "running",
    periodEnd: new Date(Date.now() + 86_400_000).toISOString(),
    unit: "km",
    lanes: [],
    plan: { hasOvertake: true, overtakenIds: ["u-2", "synth:running:0"] } as never,
    ...overrides,
  };
}

describe("OvertakeMessagePicker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth = { user: { id: "u-1" }, accessToken: "tok", offlineMode: false };
  });

  it("renders null for pre-migration receipts missing fieldId", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(createElement(OvertakeMessagePicker, { moment: makeMoment({ fieldId: undefined }) }));
    });
    expect(renderer.toJSON()).toBeNull();
  });

  it("sends selected preset and shows sent confirmation", async () => {
    mocks.sendOvertakeMessage.mockResolvedValueOnce({
      id: "m-1",
      body: "On your left.",
    });

    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(createElement(OvertakeMessagePicker, { moment: makeMoment() }));
    });
    const buttons = renderer.root.findAllByType("Pressable" as never);
    expect(buttons).toHaveLength(6);

    const onYourLeft = buttons.find((b) => b.props.accessibilityLabel === "Send On your left.");
    expect(onYourLeft).toBeDefined();

    await act(async () => {
      await onYourLeft!.props.onPress();
    });

    expect(mocks.sendOvertakeMessage).toHaveBeenCalledWith("tok", {
      overtakeReceiptId: "44444444-4444-4444-8444-444444444444",
      presetKey: "overtake_on_your_left",
    });
    expect(mocks.playCue).toHaveBeenCalledWith("success");
    const texts = renderer.root.findAllByType("Text" as never).map((t) => String(t.props.children));
    expect(texts.some((t) => t.includes("On your left."))).toBe(true);
  });
});
