import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync,
  scheduleNotificationAsync,
} from "expo-notifications";
import { reconcileWaveStartReminders, scheduleWaveStartReminder } from "./wave-start-reminder";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  cancelScheduledNotificationAsync: vi.fn(),
  getAllScheduledNotificationsAsync: vi.fn(),
  scheduleNotificationAsync: vi.fn(),
}));

const wave = { sport: "running", waveStart: "2099-01-02T11:00:00.000Z" } as const;
const identifier = `wave-start:athlete:running:${Date.parse(wave.waveStart)}`;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAllScheduledNotificationsAsync).mockResolvedValue([]);
});

describe("wave start reminders", () => {
  it("schedules once at the registered start and routes to Compete", async () => {
    await scheduleWaveStartReminder("athlete", wave);
    expect(scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
      identifier,
      trigger: expect.objectContaining({ date: new Date(wave.waveStart) }),
      content: expect.objectContaining({ data: { path: "/arena" } }),
    }));
    vi.mocked(getAllScheduledNotificationsAsync).mockResolvedValue([{ identifier } as never]);
    await scheduleWaveStartReminder("athlete", wave);
    await scheduleWaveStartReminder("athlete", { ...wave, waveStart: "2000-01-01T00:00:00Z" });
    expect(scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  });

  it("keeps an active reminder and cancels it after the athlete leaves the wave", async () => {
    vi.mocked(getAllScheduledNotificationsAsync).mockResolvedValue([
      { identifier } as never,
      { identifier: "unrelated-notification" } as never,
    ]);
    await reconcileWaveStartReminders("athlete", [wave]);
    expect(cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    await reconcileWaveStartReminders("athlete", []);
    expect(cancelScheduledNotificationAsync).toHaveBeenCalledExactlyOnceWith(identifier);
  });
});
