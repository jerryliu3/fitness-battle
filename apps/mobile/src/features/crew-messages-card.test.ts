import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: { user: { id: "u-1" }, accessToken: "tok", offlineMode: false },
  fetchScopeMessages: vi.fn(),
  sendScopeBroadcastMessage: vi.fn(),
  toggleMessageReaction: vi.fn(),
  deleteContextualMessage: vi.fn(),
  reportContextualMessage: vi.fn(),
  playCue: vi.fn(),
}));

vi.mock("react-native", () => ({
  Pressable: "Pressable",
  StyleSheet: { hairlineWidth: 1, create: (v: unknown) => v },
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
}));
vi.mock("../lib/auth", () => ({ useAuth: () => mocks.auth }));
vi.mock("../lib/messages-api", () => ({
  fetchScopeMessages: mocks.fetchScopeMessages,
  sendScopeBroadcastMessage: mocks.sendScopeBroadcastMessage,
  toggleMessageReaction: mocks.toggleMessageReaction,
  deleteContextualMessage: mocks.deleteContextualMessage,
  reportContextualMessage: mocks.reportContextualMessage,
}));
vi.mock("../lib/haptics", () => ({ playCue: mocks.playCue }));
vi.mock("../theme", () => ({
  useThemeColors: () => ({
    card: "#fff",
    line: "#eee",
    muted: "#666",
    paper: "#fafafa",
    ink: "#111",
    tennis: "#facc15",
    actionSoft: "#fef3c7",
    textOnAction: "#111",
    statusError: "#dc2626",
  }),
}));
vi.mock("../ui/section", () => ({ AppText: "AppText", textStyle: () => ({}) }));
vi.mock("../ui/user-avatar", () => ({ UserAvatar: "UserAvatar" }));

import { CrewMessagesCard } from "./crew-messages-card";

describe("CrewMessagesCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchScopeMessages.mockResolvedValue([
      {
        id: "m-1",
        scopeType: "crew",
        scopeId: "c-1",
        senderAthleteId: "u-2",
        senderName: "Alex",
        triggerType: "manual",
        presetKey: "crew_nice_work",
        body: "Nice work out there!",
        context: {},
        recipients: [],
        reactions: [],
        createdAt: "2026-12-25T00:00:00.000Z",
      },
    ]);
  });

  it("loads crew messages, posts a crew preset, toggles reaction, and reports", async () => {
    mocks.sendScopeBroadcastMessage.mockResolvedValueOnce({
      id: "m-2",
      scopeType: "crew",
      scopeId: "c-1",
      senderAthleteId: "u-1",
      senderName: "Jerry",
      triggerType: "manual",
      presetKey: "crew_hit_target",
      body: "Let’s hit our target this week!",
      context: {},
      recipients: [],
      reactions: [],
      createdAt: "2026-12-25T00:05:00.000Z",
    });
    mocks.toggleMessageReaction.mockResolvedValueOnce({
      reacted: true,
      reactions: [{ key: "fire", count: 1, reacted: true }],
    });
    mocks.reportContextualMessage.mockResolvedValueOnce(undefined);

    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(CrewMessagesCard, { crewId: "c-1" }));
    });
    expect(mocks.fetchScopeMessages).toHaveBeenCalledWith("tok", "crew", "c-1");

    const postBtn = renderer.root
      .findAllByType("Pressable" as never)
      .find((b) => b.props.accessibilityLabel === "Post Let’s hit our target this week!");
    await act(async () => {
      await postBtn!.props.onPress();
    });
    expect(mocks.sendScopeBroadcastMessage).toHaveBeenCalledWith("tok", {
      scopeType: "crew",
      scopeId: "c-1",
      presetKey: "crew_hit_target",
    });

    const fireBtn = renderer.root
      .findAllByType("Pressable" as never)
      .find((b) => b.props.accessibilityLabel === "React Fire");
    await act(async () => {
      await fireBtn!.props.onPress();
    });
    expect(mocks.toggleMessageReaction).toHaveBeenCalledWith("tok", "m-2", "fire");

    const reportBtn = renderer.root
      .findAllByType("Pressable" as never)
      .find((b) => b.props.accessibilityLabel === "Report message m-1");
    await act(async () => {
      await reportBtn!.props.onPress();
    });
    expect(mocks.reportContextualMessage).toHaveBeenCalledWith("tok", "m-1", "inappropriate");
  });

  it("supports replying with free-text and soft-deleting own messages", async () => {
    mocks.sendScopeBroadcastMessage.mockResolvedValueOnce({
      id: "m-3",
      scopeType: "crew",
      scopeId: "c-1",
      senderAthleteId: "u-1",
      senderName: "Jerry",
      triggerType: "manual",
      presetKey: null,
      body: "See you at 7am!",
      context: {},
      recipients: [],
      reactions: [],
      parentId: "m-1",
      createdAt: "2026-12-25T01:00:00.000Z",
    });
    mocks.deleteContextualMessage.mockResolvedValueOnce(undefined);

    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(CrewMessagesCard, { crewId: "c-1" }));
    });

    const replyBtn = renderer.root
      .findAllByType("Pressable" as never)
      .find((b) => b.props.accessibilityLabel === "Reply to Alex");
    act(() => {
      replyBtn!.props.onPress();
    });

    const input = renderer.root.findByType("TextInput" as never);
    act(() => {
      input.props.onChangeText("See you at 7am!");
    });

    const sendBtn = renderer.root
      .findAllByType("Pressable" as never)
      .find((b) => b.props.accessibilityLabel === "Send crew note");
    await act(async () => {
      await sendBtn!.props.onPress();
    });

    expect(mocks.sendScopeBroadcastMessage).toHaveBeenCalledWith("tok", {
      scopeType: "crew",
      scopeId: "c-1",
      body: "See you at 7am!",
      parentId: "m-1",
    });

    const deleteBtn = renderer.root
      .findAllByType("Pressable" as never)
      .find((b) => b.props.accessibilityLabel === "Delete message m-3");
    await act(async () => {
      await deleteBtn!.props.onPress();
    });
    expect(mocks.deleteContextualMessage).toHaveBeenCalledWith("tok", "m-3");
  });
});
