// Local Next.js routes may compile on the first request.
// Next.js dev may compile API routes on first hit (often >60s on a cold start).
const DEFAULT_TIMEOUT_MS = process.env.NODE_ENV === "development" ? 120_000 : 15_000;

/** React Native's bundled AbortSignal has no static timeout() method. */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  milliseconds = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), milliseconds);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
