import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { initialPortrait, portraitGroups, portraitSvg, type SportId } from "@fitness-battle/shared";

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");

const db = createClient(url, key, { auth: { persistSession: false } });
const apply = process.argv.includes("--apply");
const missing = "avatar_url.is.null,avatar_url.eq.";
const uploads = new Map<string, string>();
const seeded = /^(?:00000000-0000-4000-8000-000000000001|([1-7])\1{7}-\1{4}-4\1{3}-8\1{3}-\1{12}|a11ce000-0000-4000-8000-[0-9]{12})$/;

async function main() {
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
      portrait.color = hash[1]! % portraitGroups[3].options.length;
      const path = `presets/v1/${portrait.face}-${portrait.activity}-${portrait.tone}-${portrait.color}.jpg`;
      let avatarUrl = uploads.get(path);
      if (!avatarUrl) {
        const jpeg = await sharp(Buffer.from(portraitSvg(portrait)), { density: 288 })
          .jpeg({ quality: 95, mozjpeg: true })
          .toBuffer();
        const bucket = db.storage.from("avatars");
        const { error: uploadError } = await bucket.upload(path, jpeg, { contentType: "image/jpeg", upsert: true });
        if (uploadError) throw uploadError;
        avatarUrl = bucket.getPublicUrl(path).data.publicUrl;
        uploads.set(path, avatarUrl);
      }
      const { data: written, error: updateError } = await db.from("profiles")
        .update({ avatar_url: avatarUrl }).eq("id", profile.id).or(missing).select("id");
      if (updateError) throw updateError;
      updated += written.length;
    }
  }
  console.log(apply ? `Updated ${updated} of ${matched} matched profiles.` : `Dry run: ${matched} profiles without photos.`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error.message ?? "Avatar backfill failed.");
  process.exitCode = 1;
});
