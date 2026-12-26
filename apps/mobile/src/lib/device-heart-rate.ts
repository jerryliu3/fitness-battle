import { Platform } from "react-native";
import { resolveAppleHealthKit } from "./apple-health-kit";
import { createAppleHealthDeps } from "./device-health";

export interface DeviceHeartRateSample {
  at: string;
  bpm: number;
}

function appleHealthKit() {
  const kit = resolveAppleHealthKit(createAppleHealthDeps());
  return typeof kit === "string" ? null : kit;
}

/** Daily Rhythm only. Keep these readings out of the ingest and account stores. */
export async function readDeviceHeartRate(
  startDate: string,
  endDate: string,
): Promise<DeviceHeartRateSample[]> {
  if (startDate >= endDate) return [];
  if (Platform.OS === "ios") {
    const read = appleHealthKit()?.getHeartRateSamples;
    if (!read) return [];
    return new Promise((resolve, reject) => {
      read({ startDate, endDate }, (error, samples) => {
        if (error) reject(error);
        else resolve((samples ?? []).map(({ startDate: at, value: bpm }) => ({ at, bpm })));
      });
    });
  }

  if (Platform.OS !== "android") return [];
  const health = require("react-native-health-connect") as typeof import("react-native-health-connect");
  if (!await health.initialize()) return [];
  const grants = await health.getGrantedPermissions();
  if (!grants.some(grant => grant.recordType === "HeartRate" && grant.accessType === "read")) return [];

  const timeRangeFilter = { operator: "between", startTime: startDate, endTime: endDate } as const;
  const samples: DeviceHeartRateSample[] = [];
  let pageToken: string | undefined;
  do {
    const page = await health.readRecords("HeartRate", { timeRangeFilter, pageToken });
    for (const record of page.records) {
      for (const sample of record.samples) {
        samples.push({ at: sample.time, bpm: sample.beatsPerMinute });
      }
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return samples;
}
