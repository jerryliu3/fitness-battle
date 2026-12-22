export const ATHLETE_PAGE_SIZE = 25;
export const ATHLETE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function athleteDirectoryQuery(params: URLSearchParams) {
  const query = (params.get("q") ?? "").trim();
  const rawPage = params.get("page") ?? "0";
  if (query.length > 100 || !/^\d{1,4}$/.test(rawPage)) throw new Error("invalid_directory_query");
  const page = Number(rawPage);
  if (page > 400) throw new Error("invalid_directory_query");
  // Escape SQL LIKE metacharacters; do not interpolate into PostgREST filter syntax.
  const pattern = "%" + query.replace(/[\\%_]/g, char => "\\" + char) + "%";
  return { query, page, pattern, exactId: ATHLETE_UUID.test(query) };
}

export type AdminAthleteIdentity = { id: string; displayName: string | null };
export type AdminAthleteField = { id: string; name: string; sport: string; wave_start: string; week_end: string };
