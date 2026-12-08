import type { MetadataRoute } from "next";

const DISALLOWED_PATHS = [
  "/api/",
  "/design/",
  "/ux/",
  "/admin/",
  "/app/admin/",
  "/app/pace/result/",
  "/app/pace/athlete/",
  "/app/pace/replay",
  "/app/pace/search",
  "/app/pace/compare",
  "/app/pace/history",
  "/pace/result/",
  "/pace/athlete/",
  "/pace/replay",
  "/pace/search",
  "/pace/compare",
  "/pace/history",
];

const AI_SCRAPERS = [
  "GPTBot",
  "CCBot",
  "ClaudeBot",
  "anthropic-ai",
  "Bytespider",
  "PetalBot",
  "Amazonbot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: DISALLOWED_PATHS,
      },
      ...AI_SCRAPERS.map((userAgent) => ({
        userAgent,
        disallow: "/",
      })),
    ],
  };
}
