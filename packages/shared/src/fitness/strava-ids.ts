/** Prefer Strava `id_str` so 64-bit ids survive JS `JSON.parse` number rounding. */
export function stravaObjectId(fields: {
  id?: number | string | null;
  id_str?: string | null;
}): string {
  const fromStr = fields.id_str?.trim();
  if (fromStr) return fromStr;
  if (fields.id != null && fields.id !== "") return String(fields.id);
  throw new Error("missing_strava_id");
}

export function stravaAthleteId(
  athlete?: { id?: number; id_str?: string } | null,
): string | undefined {
  if (!athlete) return undefined;
  try {
    return stravaObjectId(athlete);
  } catch {
    return undefined;
  }
}

/**
 * Read a Strava numeric id from webhook JSON text without passing through JS Number.
 * Prefers `{field}_str` when present.
 */
export function stravaIdFromWebhookJson(rawJson: string, field: string): string | null {
  const strQuoted = new RegExp(`"${field}_str"\\s*:\\s*"([^"]+)"`);
  const strMatch = rawJson.match(strQuoted);
  if (strMatch?.[1]) return strMatch[1];

  const numField = new RegExp(`"${field}"\\s*:\\s*(\\d+)`);
  const numMatch = rawJson.match(numField);
  if (numMatch?.[1]) return numMatch[1];

  return null;
}