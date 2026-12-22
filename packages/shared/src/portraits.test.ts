import { describe, expect, it } from "vitest";
import {
  initialPortrait,
  parsePortrait,
  portraitForAvatarEditor,
  portraitFromAvatarUrl,
  type Portrait,
} from "./portraits";

describe("portraits", () => {
  it("parsePortrait accepts in-range indices", () => {
    const p: Portrait = { face: 1, tone: 4, activity: 2, color: 5 };
    expect(parsePortrait(p)).toEqual(p);
    expect(parsePortrait({ ...p, face: 2 })).toBeUndefined();
  });

  it("portraitFromAvatarUrl reads preset storage paths", () => {
    expect(
      portraitFromAvatarUrl(
        "https://x.supabase.co/storage/v1/object/public/avatars/presets/v1/1-2-3-4.jpg",
      ),
    ).toEqual({ face: 1, activity: 2, tone: 3, color: 4 });
    expect(portraitFromAvatarUrl("user-1/avatar.jpg")).toBeUndefined();
  });

  it("portraitForAvatarEditor prefers stored portrait over sport defaults", () => {
    const stored = { face: 1, tone: 6, activity: 3, color: 4 };
    expect(
      portraitForAvatarEditor({
        primary: "running",
        avatarUrl: "https://example.com/user-1/avatar.jpg",
        avatarPortrait: stored,
      }),
    ).toEqual(stored);
    expect(
      portraitForAvatarEditor({
        primary: "running",
        avatarUrl: "https://x/avatars/presets/v1/0-1-2-3.jpg",
      }),
    ).toEqual({ face: 0, activity: 1, tone: 2, color: 3 });
    expect(portraitForAvatarEditor({ primary: "cycling" })).toEqual(
      initialPortrait("cycling"),
    );
  });
});