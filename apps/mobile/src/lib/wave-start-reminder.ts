import { sportById, type CompeteState } from "@fitness-battle/shared";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

type Wave = Pick<CompeteState["enrollments"][number], "sport" | "waveStart">;
const prefix = "wave-start:";
let pending: Promise<unknown> = Promise.resolve();

function serialize(work: () => Promise<void>) {
  const next = pending.then(work);
  pending = next.catch(() => {});
  return next;
}

function reminderId(accountId: string, wave: Wave) {
  return `${prefix}${accountId}:${wave.sport}:${Date.parse(wave.waveStart)}`;
}

export function scheduleWaveStartReminder(accountId: string, wave: Wave) {
  return serialize(async () => {
    const date = new Date(wave.waveStart);
    if (Platform.OS === "web" || !(date.getTime() > Date.now())) return;
    const identifier = reminderId(accountId, wave);
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    if (scheduled.some(request => request.identifier === identifier)) return;

    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: "Your wave is live",
        body: `Your ${sportById(wave.sport).name.toLowerCase()} event has started.`,
        sound: "default",
        data: { path: "/arena" },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: "default" },
    });
  });
}

export function reconcileWaveStartReminders(accountId: string | null, enrollments: readonly Wave[]) {
  return serialize(async () => {
    if (Platform.OS === "web") return;
    const active = new Set(accountId ? enrollments.map(wave => reminderId(accountId, wave)) : []);
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(scheduled
      .filter(({ identifier }) => identifier.startsWith(prefix) && !active.has(identifier))
      .map(({ identifier }) => Notifications.cancelScheduledNotificationAsync(identifier)));
  });
}
