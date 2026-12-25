import * as FileSystem from "expo-file-system/legacy";

const customModelFrames = new Map<string, string[]>();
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
 * Caches one or more baked glTF 2.0 binary (.glb) stride frames from `RacerStudio`
 * into Expo's local cache directory so native `@rnmapbox/maps` `<Models>` can load
 * them as `file://` URIs and animate the user's custom 3D racer natively in Metal.
 */
export async function cacheCustomRacerGlb(
  userId: string,
  glbBase64OrFrames: string | string[],
): Promise<string | null> {
  try {
    if (!FileSystem.cacheDirectory) return null;
    const frames = Array.isArray(glbBase64OrFrames)
      ? glbBase64OrFrames.filter(Boolean)
      : glbBase64OrFrames
        ? [glbBase64OrFrames]
        : [];
    if (frames.length === 0) return null;

    const dir = `${FileSystem.cacheDirectory}racers/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const stamp = Date.now();

    const uris = await Promise.all(
      frames.map(async (b64, idx) => {
        const uri = `${dir}${safeId}-${stamp}-f${idx}.glb`;
        await FileSystem.writeAsStringAsync(uri, b64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        return uri;
      }),
    );

    customModelFrames.set(userId, uris);
    notify();

    // Prune older cached frame sets for this user so disk usage stays bounded.
    const prefix = `${safeId}-`;
    const currentPrefix = `${safeId}-${stamp}-`;
    void FileSystem.readDirectoryAsync(dir)
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith(prefix) && !name.startsWith(currentPrefix))
            .map((name) => FileSystem.deleteAsync(`${dir}${name}`, { idempotent: true })),
        ),
      )
      .catch(() => {});

    return uris[0] ?? null;
  } catch {
    return null;
  }
}

export function getCustomRacerGlbUri(userId?: string | null): string | null {
  if (!userId) return null;
  return customModelFrames.get(userId)?.[0] ?? null;
}

export function getCustomRacerGlbUris(userId?: string | null): string[] | null {
  if (!userId) return null;
  const list = customModelFrames.get(userId);
  return list && list.length > 0 ? list : null;
}
