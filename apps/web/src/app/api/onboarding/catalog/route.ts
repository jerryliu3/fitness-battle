import { NextResponse } from "next/server";
import { bundledOnboardingCatalog } from "@fitness-battle/shared";
import { getOnboardingCatalog } from "@/lib/onboarding-catalog";

export const dynamic = "force-dynamic";

const cacheHeaders = {
  "Cache-Control": "public, max-age=300, stale-while-revalidate=86400",
};

export async function GET() {
  try {
    const catalog = await getOnboardingCatalog();
    return NextResponse.json(catalog, { headers: cacheHeaders });
  } catch {
    return NextResponse.json(bundledOnboardingCatalog(), { headers: cacheHeaders });
  }
}
