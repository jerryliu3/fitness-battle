import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useAuth } from "../lib/auth";
import { useThemeColors } from "../theme";
import { AppText } from "../ui/section";
import { FocusButton } from "../ui/focus";

const STEPS = [
  { title: "Home", body: "Daily checkpoint, training sync, and what to do next." },
  { title: "Compete", body: "Register for weekly events and open your field." },
  { title: "Progress", body: "Activities, charts, and history import." },
  { title: "Crew", body: "Private circles, invite codes, and shared pacing." },
] as const;

function storageKey(userId: string) {
  return `post-signup-tab-tour:v1:${userId}`;
}

export function PostSignupTabTour() {
  const { user } = useAuth();
  const c = useThemeColors();
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    void AsyncStorage.getItem(storageKey(user.id))
      .then((raw) => { if (alive && raw !== "done") setVisible(true); })
      .catch(() => {});
    return () => { alive = false; };
  }, [user?.id]);

  async function dismiss() {
    if (user?.id) void AsyncStorage.setItem(storageKey(user.id), "done").catch(() => {});
    setVisible(false);
  }

  if (!visible) return null;
  const step = STEPS[index]!;
  const last = index >= STEPS.length - 1;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
      <View style={s.backdrop}>
        <View style={[s.card, { backgroundColor: c.paper, borderColor: c.line }]}>
          <AppText role="caption" secondary>App tour · {index + 1} of {STEPS.length}</AppText>
          <AppText role="heading" accessibilityRole="header">{step.title}</AppText>
          <AppText role="body" secondary>{step.body}</AppText>
          <View style={s.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Skip tour" onPress={dismiss}>
              <AppText role="label" secondary>Skip</AppText>
            </Pressable>
            <FocusButton
              label={last ? "Got it" : "Next"}
              onPress={() => (last ? void dismiss() : setIndex((value) => value + 1))}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(20, 43, 59, 0.45)", justifyContent: "flex-end", padding: 16, paddingBottom: 28 },
  card: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 10 },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
});