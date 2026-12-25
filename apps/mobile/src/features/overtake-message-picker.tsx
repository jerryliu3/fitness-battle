import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  OVERTAKE_MESSAGE_PRESETS,
  canPromptOvertakeMessage,
  type CompetitionMoment,
  type ContextualMessage,
} from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import { sendOvertakeMessage } from "../lib/messages-api";
import { playCue } from "../lib/haptics";
import { useThemeColors } from "../theme";
import { textStyle } from "../ui/section";

export function OvertakeMessagePicker({ moment }: { moment: CompetitionMoment }) {
  const c = useThemeColors();
  const { user, accessToken, offlineMode } = useAuth();
  const overtakenIds = moment.plan.overtakenIds;
  const [selectedIds, setSelectedIds] = useState<string[]>(() => [...overtakenIds]);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [sent, setSent] = useState<ContextualMessage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const nameById = useMemo(
    () => new Map(moment.lanes.map((lane) => [lane.id, lane.name])),
    [moment.lanes],
  );

  if (!user || offlineMode || !accessToken || !canPromptOvertakeMessage(moment)) {
    return null;
  }

  const receiptId = moment.receiptId!;
  const activeRecipients = selectedIds.length > 0 ? selectedIds : overtakenIds;

  const toggleRecipient = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const onPick = async (presetKey: string) => {
    if (sendingKey || sent) return;
    setSendingKey(presetKey);
    setError(null);
    try {
      const subset =
        activeRecipients.length < overtakenIds.length ? activeRecipients : undefined;
      const message = await sendOvertakeMessage(accessToken, {
        overtakeReceiptId: receiptId,
        presetKey,
        ...(subset ? { recipientAthleteIds: subset } : {}),
      });
      setSent(message);
      playCue("success");
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not send message. Try again.",
      );
    } finally {
      setSendingKey(null);
    }
  };

  const count = activeRecipients.length;
  const heading =
    count === 1
      ? `Send a note to ${nameById.get(activeRecipients[0]!) ?? "the rival you passed"}`
      : `Send a note to ${count} rivals you passed`;

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line }]}>
      <Text style={[textStyle("caption"), { color: c.muted }]}>{heading}</Text>
      {!sent && overtakenIds.length > 1 ? (
        <View style={styles.targets}>
          {overtakenIds.map((id) => {
            const selected = activeRecipients.includes(id);
            const label = (nameById.get(id) ?? "Rival").split(" ")[0];
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Toggle ${label}`}
                onPress={() => toggleRecipient(id)}
                style={[
                  styles.targetPill,
                  {
                    backgroundColor: selected ? c.actionSoft : c.paper,
                    borderColor: selected ? c.tennis : c.line,
                  },
                ]}
              >
                <Text style={[textStyle("caption"), { color: c.ink }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {sent ? (
        <View style={[styles.sentRow, { backgroundColor: c.actionSoft }]}>
          <Text style={[textStyle("label"), { color: c.ink }]}>
            Sent: “{sent.body}”
          </Text>
        </View>
      ) : (
        <View style={styles.chips}>
          {OVERTAKE_MESSAGE_PRESETS.map((preset) => {
            const busy = sendingKey === preset.key;
            return (
              <Pressable
                key={preset.key}
                accessibilityRole="button"
                accessibilityLabel={`Send ${preset.label}`}
                disabled={Boolean(sendingKey)}
                onPress={() => void onPick(preset.key)}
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
      )}
      {error ? (
        <Text style={[textStyle("caption"), { color: c.statusError }]}>{error}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 8,
    marginBottom: 12,
  },
  targets: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  targetPill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sentRow: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
