import { NextResponse } from "next/server";

const LATEST_MOBILE_VERSION = process.env.LATEST_MOBILE_VERSION || "0.5.0";
const IOS_STORE_URL = "itms-apps://apps.apple.com/app/id6822939070";
const ANDROID_STORE_URL =
  process.env.ANDROID_STORE_URL ||
  "https://play.google.com/store/apps/details?id=com.overtaek.app";
const RELEASE_NOTES = process.env.LATEST_MOBILE_RELEASE_NOTES?.trim() ?? "";

function envEnabled(name: string): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

/** When true, production mobile builds may show an in-app store update sheet. */
const PROMPT_STORE_UPDATE = envEnabled("LATEST_MOBILE_STORE_PROMPT");

export function GET() {
  return NextResponse.json(
    {
      latestVersion: LATEST_MOBILE_VERSION,
      promptStoreUpdate: PROMPT_STORE_UPDATE,
      iosStoreUrl: IOS_STORE_URL,
      androidStoreUrl: ANDROID_STORE_URL,
      ...(RELEASE_NOTES ? { releaseNotes: RELEASE_NOTES } : {}),
    },
    {
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=300",
      },
    },
  );
}