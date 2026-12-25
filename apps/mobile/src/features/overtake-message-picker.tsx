import { useState } from "react";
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
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [sent, setSent] = useState<ContextualMessage | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user || offlineMode || !accessToken || !canPromptOvertakeMessage(moment)) {
    return null;
  }

  const receiptId = moment.receiptId!;

  const onPick = async (presetKey: string) => {
    if (sendingKey || sent) return;
    setSendingKey(presetKey);
    setError(null);
    try {
      const message = await sendOvertakeMessage(accessToken, {
        overtakeReceiptId: receiptId,
        presetKey,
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

  const count = moment.plan.overtakenIds.length;
  const heading =
    count === 1 ? "Send a note to the rival you passed" : `Send a note to all ${count} rivals you passed`;

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line }]}>
      <Text style={[textStyle("caption"), { color: c.muted }]}>{heading}</Text>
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
