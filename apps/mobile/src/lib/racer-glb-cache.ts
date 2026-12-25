import * as FileSystem from "expo-file-system/legacy";

const customModelUris = new Map<string, string>();
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

export function subscribeCustomRacerModels(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Caches a baked glTF 2.0 binary (.glb) from `RacerStudio` into Expo's local cache
 * directory so native `@rnmapbox/maps` `<Models>` can load it as a `file://` URI.
 */
export async function cacheCustomRacerGlb(
  userId: string,
  glbBase64: string,
): Promise<string | null> {
  try {
    const dir = `${FileSystem.cacheDirectory ?? ""}racers/`;
    if (!FileSystem.cacheDirectory) return null;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const uri = `${dir}${safeId}-${Date.now()}.glb`;
    await FileSystem.writeAsStringAsync(uri, glbBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    customModelUris.set(userId, uri);
    notify();
    return uri;
  } catch {
    return null;
  }
}

export function getCustomRacerGlbUri(userId?: string | null): string | null {
  if (!userId) return null;
  return customModelUris.get(userId) ?? null;
}
