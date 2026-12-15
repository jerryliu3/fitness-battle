import { expect, it } from "vitest";
import { accountDataOrigin, isSupabaseConfigured } from "./account-runtime";
import { legacyDemoKeys, serializeLegacyDemoBackup } from "./legacy-demo";
it("synthetic provenance is independent of a real backend session", () => {
  expect(accountDataOrigin("11111111-1111-4111-8111-111111111111")).toBe("synthetic");
  expect(accountDataOrigin("ordinary-user")).toBe("recorded");
  expect(isSupabaseConfigured("https://test.supabase.co", "a".repeat(30))).toBe(true);
  expect(isSupabaseConfigured("http://localhost:54621", "public-anon-key")).toBe(false);
  expect(isSupabaseConfigured("http://192.168.1.121:54621", "eyJ" + "a".repeat(45))).toBe(true);
  expect(isSupabaseConfigured("http://169.254.57.125:54621", "eyJ" + "a".repeat(45))).toBe(true);
  expect(isSupabaseConfigured("http://[fdd7:ba0d:d93d::2]:54621", "eyJ" + "a".repeat(45))).toBe(true);
  expect(isSupabaseConfigured("http://[2001:db8::2]:54621", "eyJ" + "a".repeat(45))).toBe(false);
  expect(isSupabaseConfigured("http://[fd00::2]:54621", "public-anon-key")).toBe(false);
  expect(isSupabaseConfigured("http://example.com:54621", "eyJ" + "a".repeat(45))).toBe(false);
});
it("archives only the legacy account's known cache keys", () => {
  const keys = legacyDemoKeys("athlete", "web");
  expect(keys).not.toContain("fb-compete-v1:someone-else");
  expect(JSON.parse(serializeLegacyDemoBackup("athlete", [[keys[0]!, "saved"], [keys[1]!, null]]))).toEqual({ version: 1, accountId: "athlete", origin: "legacy-local-demo", entries: { [keys[0]!]: "saved" } });
});
