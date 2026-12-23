const zone = "America/New_York";
const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function easternInput(iso: string): string {
  if (!Number.isFinite(Date.parse(iso))) return "";
  const parts = Object.fromEntries(formatter.formatToParts(new Date(iso)).map(p => [p.type, p.value]));
  return parts.year + "-" + parts.month + "-" + parts.day + "T" + parts.hour + ":" + parts.minute;
}

export function easternInstant(local: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) throw new Error("Enter a complete Eastern date and time.");
  const wall = Date.parse(local + ":00Z");
  if (!Number.isFinite(wall)) throw new Error("Invalid date or time.");
  const matches = [4, 5].map(offset => new Date(wall + offset * 3600000).toISOString()).filter(iso => easternInput(iso) === local);
  if (matches.length !== 1) throw new Error(matches.length ? "This Eastern time occurs twice when clocks fall back. Choose another time." : "This Eastern time does not exist. Check the date and daylight-saving transition.");
  return matches[0]!;
}

function shiftDate(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weeklyEventSchedule(day: string, weeks: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day + "T00:00:00Z").getUTCDay() !== 1) throw new Error("Choose a Monday start date.");
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 8) throw new Error("Duration must be 1–8 weeks.");
  const startsAt = easternInstant(day + "T06:00");
  return { startsAt, registrationClosesAt: startsAt, registrationOpensAt: easternInstant(shiftDate(day, -7) + "T00:00"), endsAt: easternInstant(shiftDate(day, weeks * 7) + "T00:00") };
}
