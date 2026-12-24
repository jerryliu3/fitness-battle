import type { Metadata } from "next";
import { HomeRhythmSyncLab } from "@/app/design/_studies/home-rhythm-sync-lab/home-rhythm-sync-lab";

export const metadata: Metadata = {
  title: "Home rhythm sync · Fitness Battle",
  description: "Interactive aurora sweep and catch-up preview for the Daily Rhythm dial.",
  robots: { index: false, follow: false },
};

export default function HomeRhythmSyncLabPage() {
  return <HomeRhythmSyncLab />;
}