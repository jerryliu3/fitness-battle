import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  CREW_MESSAGE_PRESETS,
  MAX_FREE_TEXT_MESSAGE_LENGTH,
  MESSAGE_REACTIONS,
  validateFreeTextMessage,
  type ContextualMessage,
  type MessageReactionKey,
} from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import {
  deleteContextualMessage,
  fetchScopeMessages,
  reportContextualMessage,
  sendScopeBroadcastMessage,
  toggleMessageReaction,
} from "../lib/messages-api";
import { playCue } from "../lib/haptics";
import { useThemeColors } from "../theme";
import { AppText, textStyle } from "../ui/section";
import { UserAvatar } from "../ui/user-avatar";

export function CrewMessagesCard({ crewId }: { crewId: string }) {
  const c = useThemeColors();
  const { user, accessToken, offlineMode } = useAuth();
  const [messages, setMessages] = useState<ContextualMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ContextualMessage | null>(null);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!crewId || !user || offlineMode || !accessToken) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    void fetchScopeMessages(accessToken, "crew", crewId)
      .then((rows) => {
        if (!cancelled) setMessages(rows);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [crewId, user?.id, accessToken, offlineMode]);

  if (!crewId || !user || offlineMode || !accessToken) return null;

  const onSendPreset = async (presetKey: string) => {
    if (sendingKey) return;
    setSendingKey(presetKey);
    setError(null);
    try {
      const created = await sendScopeBroadcastMessage(accessToken, {
        scopeType: "crew",
        scopeId: crewId,
        presetKey,
      });
      setMessages((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
      playCue("success");
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not post to crew.",
      );
    } finally {
      setSendingKey(null);
    }
  };

  const onSendText = async () => {
    if (sendingKey) return;
    const validated = validateFreeTextMessage(draft);
    if (!validated.ok) {
      setError(
        validated.error === "blocked_content"
          ? "Message contains disallowed content."
          : validated.error === "message_too_long"
            ? `Keep notes under ${MAX_FREE_TEXT_MESSAGE_LENGTH} characters.`
            : "Write a short note first.",
      );
      return;
    }
    setSendingKey("text");
    setError(null);
    try {
      const created = await sendScopeBroadcastMessage(accessToken, {
        scopeType: "crew",
        scopeId: crewId,
        body: validated.body,
        ...(replyTo ? { parentId: replyTo.id } : {}),
      });
      setMessages((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
      setDraft("");
      setReplyTo(null);
      playCue("success");
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not post to crew.",
      );
    } finally {
      setSendingKey(null);
    }
  };

  const onToggleReaction = async (messageId: string, key: MessageReactionKey) => {
    const token = `${messageId}:${key}`;
    if (togglingKey === token) return;
    setTogglingKey(token);
    try {
      const res = await toggleMessageReaction(accessToken, messageId, key);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions: res.reactions } : m)),
      );
      playCue("light");
    } catch {
      // Best-effort reaction toggle
    } finally {
      setTogglingKey((cur) => (cur === token ? null : cur));
    }
  };

  const onDelete = async (messageId: string) => {
    try {
      await deleteContextualMessage(accessToken, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      if (replyTo?.id === messageId) setReplyTo(null);
    } catch {
      setError("Could not delete message.");
    }
  };

  const onReport = async (messageId: string) => {
    try {
      await reportContextualMessage(accessToken, messageId, "inappropriate");
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      if (replyTo?.id === messageId) setReplyTo(null);
    } catch {
      setError("Could not report message.");
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line }]}>
      <AppText role="label">Crew notes</AppText>
      <View style={styles.presets}>
        {CREW_MESSAGE_PRESETS.map((preset) => {
          const busy = sendingKey === preset.key;
          return (
            <Pressable
              key={preset.key}
              accessibilityRole="button"
              accessibilityLabel={`Post ${preset.label}`}
              disabled={Boolean(sendingKey)}
              onPress={() => void onSendPreset(preset.key)}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: busy ? c.tennis : c.paper,
                  borderColor: busy ? c.tennis : c.line,
                  opacity: sendingKey && !busy ? 0.5 : pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text
                style={[
                  textStyle("caption"),
                  { color: busy ? c.textOnAction : c.ink },
                ]}
              >
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {replyTo ? (
        <View style={[styles.replyBar, { backgroundColor: c.paper, borderColor: c.line }]}>
          <Text style={[textStyle("caption"), { color: c.muted, flex: 1 }]} numberOfLines={1}>
            Replying to {replyTo.senderName}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel reply"
            onPress={() => setReplyTo(null)}
          >
            <Text style={[textStyle("caption"), { color: c.ink }]}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.composerRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          maxLength={MAX_FREE_TEXT_MESSAGE_LENGTH}
          placeholder={replyTo ? `Reply to ${replyTo.senderName}…` : "Write a note to your crew…"}
          placeholderTextColor={c.muted}
          accessibilityLabel="Crew note input"
          style={[
            styles.input,
            textStyle("caption"),
            { backgroundColor: c.paper, borderColor: c.line, color: c.ink },
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send crew note"
          disabled={Boolean(sendingKey) || draft.trim().length === 0}
          onPress={() => void onSendText()}
          style={[
            styles.sendBtn,
            {
              backgroundColor: c.tennis,
              opacity: sendingKey || draft.trim().length === 0 ? 0.5 : 1,
            },
          ]}
        >
          <Text style={[textStyle("caption"), { color: c.textOnAction, fontWeight: "600" }]}>
            Send
          </Text>
        </Pressable>
      </View>

      {error ? (
        <Text style={[textStyle("caption"), { color: c.statusError }]}>{error}</Text>
      ) : null}

      {messages.length > 0 ? (
        <View style={styles.list}>
          {messages.slice(0, 6).map((msg) => {
            const isOwn = msg.senderAthleteId === user.id;
            return (
              <View key={msg.id} style={[styles.row, { borderTopColor: c.line }]}>
                <UserAvatar src={msg.senderAvatarUrl} name={msg.senderName} size={28} />
                <View style={styles.rowBody}>
                  <Text style={[textStyle("caption"), { color: c.ink }]}>
                    <Text style={{ fontWeight: "600" }}>{msg.senderName}</Text> · “{msg.body}”
                  </Text>
                  <View style={styles.actionsRow}>
                    <View style={styles.reactions}>
                      {MESSAGE_REACTIONS.map((opt) => {
                        const summary = msg.reactions?.find((r) => r.key === opt.key);
                        const count = summary?.count ?? 0;
                        const reacted = summary?.reacted ?? false;
                        return (
                          <Pressable
                            key={opt.key}
                            accessibilityRole="button"
                            accessibilityLabel={`React ${opt.label}`}
                            onPress={() => void onToggleReaction(msg.id, opt.key)}
                            style={[
                              styles.reactionChip,
                              {
                                backgroundColor: reacted ? c.actionSoft : c.paper,
                                borderColor: reacted ? c.tennis : c.line,
                              },
                            ]}
                          >
                            <Text style={[textStyle("caption"), { color: c.ink }]}>
                              {opt.emoji}
                              {count > 0 ? ` ${count}` : ""}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View style={styles.metaActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Reply to ${msg.senderName}`}
                        onPress={() => setReplyTo(msg)}
                      >
                        <Text style={[textStyle("caption"), { color: c.muted }]}>Reply</Text>
                      </Pressable>
                      {isOwn ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Delete message ${msg.id}`}
                          onPress={() => void onDelete(msg.id)}
                        >
                          <Text style={[textStyle("caption"), { color: c.muted }]}>Delete</Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Report message ${msg.id}`}
                          onPress={() => void onReport(msg.id)}
                        >
                          <Text style={[textStyle("caption"), { color: c.muted }]}>Report</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  presets: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  replyBar: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  composerRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sendBtn: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  list: {
    gap: 8,
  },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
  },
  rowBody: {
    flex: 1,
    gap: 6,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  reactions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  metaActions: {
    flexDirection: "row",
    gap: 10,
  },
  reactionChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
});
