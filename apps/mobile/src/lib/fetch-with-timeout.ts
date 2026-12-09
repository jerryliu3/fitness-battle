// Local Next.js routes may compile on the first request.
const DEFAULT_TIMEOUT_MS = process.env.NODE_ENV === "development" ? 60_000 : 15_000;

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
