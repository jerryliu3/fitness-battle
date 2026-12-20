import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  initialPortrait,
  portraitGroups,
  portraitSvg,
  presetAvatarStoragePath,
  type Portrait,
  type SportId,
} from "@fitness-battle/shared";

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");

const db = createClient(url, key, { auth: { persistSession: false } });
const apply = process.argv.includes("--apply");
const refreshPresets = process.argv.includes("--refresh-presets");
const missing = "avatar_url.is.null,avatar_url.eq.";
const uploads = new Map<string, string>();
const seeded = /^(?:00000000-0000-4000-8000-000000000001|([1-7])\1{7}-\1{4}-4\1{3}-8\1{3}-\1{12}|a11ce000-0000-4000-8000-[0-9]{12})$/;

const colorCount = portraitGroups.find(g => g.field === "color")!.options.length;

async function renderPresetJpeg(portrait: Portrait) {
  return sharp(Buffer.from(portraitSvg(portrait)), { density: 288 })
    .jpeg({ quality: 95, mozjpeg: true })
    .toBuffer();
}

async function uploadPreset(
  client: SupabaseClient,
  portrait: Portrait,
  cache: Map<string, string>,
) {
  const path = presetAvatarStoragePath(portrait);
  let avatarUrl = cache.get(path);
  if (!avatarUrl) {
    const jpeg = await renderPresetJpeg(portrait);
    const bucket = client.storage.from("avatars");
    const { error: uploadError } = await bucket.upload(path, jpeg, { contentType: "image/jpeg", upsert: true });
    if (uploadError) throw uploadError;
    avatarUrl = bucket.getPublicUrl(path).data.publicUrl;
    cache.set(path, avatarUrl);
  }
  return avatarUrl;
}

async function refreshAllPresets() {
  const total = 2 * 5 * 8 * colorCount;
  if (!apply) {
    console.log(`Dry run: would refresh ${total} preset avatars under presets/v1/*.jpg`);
    return;
  }
  let refreshed = 0;
  for (let face = 0; face < 2; face++) {
    for (let activity = 0; activity < 5; activity++) {
      for (let tone = 0; tone < 8; tone++) {
        for (let color = 0; color < colorCount; color++) {
          await uploadPreset(db, { face, activity, tone, color }, uploads);
          refreshed++;
        }
      }
    }
  }
  console.log(`Refreshed ${refreshed} preset files in avatars storage.`);
}

async function backfillProfiles() {
  let cursor: string | undefined;
  let matched = 0;
  let updated = 0;
  for (;;) {
    let query = db.from("profiles").select("id,gender,primary_sport").or(missing).order("id").limit(200);
    if (cursor) query = query.gt("id", cursor);
    const { data, error } = await query;
    if (error) throw error;
    if (!data.length) break;
    for (const profile of data) {
      cursor = profile.id;
      matched++;
      if (!apply) continue;

      // Stable pseudorandom assignments let interrupted runs reuse preset files.
      const hash = createHash("sha256").update(`avatar-backfill-v1:${profile.id}`).digest();
      const portrait = initialPortrait(profile.primary_sport as SportId | null);
      portrait.face = seeded.test(profile.id) ? hash[0]! % 2 : Number(profile.gender === "female");
      portrait.color = hash[1]! % colorCount;
      const avatarUrl = await uploadPreset(db, portrait, uploads);
      const { data: written, error: updateError } = await db.from("profiles")
        .update({ avatar_url: avatarUrl }).eq("id", profile.id).or(missing).select("id");
      if (updateError) throw updateError;
      updated += written.length;
    }
  }
  console.log(apply ? `Updated ${updated} of ${matched} matched profiles.` : `Dry run: ${matched} profiles without photos.`);
}

async function main() {
  if (refreshPresets) await refreshAllPresets();
  await backfillProfiles();
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error.message ?? "Avatar backfill failed.");
  process.exitCode = 1;
});