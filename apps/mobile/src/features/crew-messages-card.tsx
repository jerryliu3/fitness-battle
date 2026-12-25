import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  CREW_MESSAGE_PRESETS,
  MESSAGE_REACTIONS,
  type ContextualMessage,
  type MessageReactionKey,
} from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import {
  fetchScopeMessages,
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
      {error ? (
        <Text style={[textStyle("caption"), { color: c.statusError }]}>{error}</Text>
      ) : null}
      {messages.length > 0 ? (
        <View style={styles.list}>
          {messages.slice(0, 5).map((msg) => (
            <View key={msg.id} style={[styles.row, { borderTopColor: c.line }]}>
              <UserAvatar src={msg.senderAvatarUrl} name={msg.senderName} size={28} />
              <View style={styles.rowBody}>
                <Text style={[textStyle("caption"), { color: c.ink }]}>
                  <Text style={{ fontWeight: "600" }}>{msg.senderName}</Text> · “{msg.body}”
                </Text>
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
              </View>
            </View>
          ))}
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
  reactions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  reactionChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
});
