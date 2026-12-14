import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { studioBrowser } from "./studio-browser.mjs";

const host = new URL("../studio-host/", import.meta.url);
const asset = new URL("../assets/studio/scene.html", import.meta.url);
const sports = ["none", "cycling", "running", "strength"];
const times = {
  standard: [0, 240, 480, 720, 960, 1200],
  featured: [0, 120, 240, 360, 480, 600, 720, 750, 840, 960, 1080, 1200, 1320],
};
const samples = (primary, secondary) => primary === "cycling" && secondary === "running" ? times.featured : times.standard;
const [renderer, ambient, controller, styles] = await Promise.all(
  ["renderer.js", "ambient.js", "scene.js", "scene.css"].map(file => readFile(new URL(file, host), "utf8")),
);
const rendererHash = source => createHash("sha256").update(source.trim()).digest("hex");
const hash = rendererHash(renderer);
async function build(target, frames) {
  await writeFile(target, `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Personal Studio</title><style>${styles}</style></head><body>
<div class="art"><canvas width="800" height="1280"></canvas><img class="frame" alt=""><img class="frame" alt="">
<svg class="ambient-window" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
<defs><clipPath id="ambient-glazing"><polygon/><polygon/></clipPath>
<radialGradient id="ambient-cloud"><stop stop-color="#fffaf0" stop-opacity=".83"/><stop offset=".55" stop-color="#fffaf0" stop-opacity=".44"/><stop offset="1" stop-color="#fffaf0" stop-opacity="0"/></radialGradient>
<linearGradient id="ambient-glint"><stop stop-color="#e3f3ff" stop-opacity="0"/><stop offset=".48" stop-color="#f3f8ff" stop-opacity=".65"/><stop offset="1" stop-color="#e3f3ff" stop-opacity="0"/></linearGradient></defs>
<g clip-path="url(#ambient-glazing)"><g class="window-coordinates"><g class="event-drawing"/></g></g></svg><div class="ceiling"></div>
<svg class="clock" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="#e9dbc3" stroke="#ac9876" stroke-width="1.4"/><circle cx="20" cy="20" r="14.6" fill="none" stroke="#827967" stroke-width="1.5" stroke-dasharray=".8 6.844" /><path id="hour" d="M20 20v-7" stroke="#34342e" stroke-width="1.8" stroke-linecap="round"/><path id="minute" d="M20 20v-11" stroke="#34342e" stroke-width="1.2" stroke-linecap="round"/><circle cx="20" cy="20" r="1.6" fill="#34342e"/></svg></div>
<script>
/* Studio renderer ${hash} */
${renderer}\nconst studioFrames=${JSON.stringify(frames)};const studioTimes=${JSON.stringify(times)};\n${ambient}\n${controller}</script></body></html>\n`);
}
if (process.argv.includes("--render")) {
  const dir = await mkdtemp(join(tmpdir(), "personal-studio-"));
  const scratch = pathToFileURL(join(dir, "scene.html"));
  try {
    await build(scratch, {});
    const browser = await studioBrowser();
    const frames = {};
    try {
      await browser.navigate(scratch.href + "?qa&generate");
      for (const primary of sports) {
        for (const secondary of sports) {
          for (const time of samples(primary, secondary)) {
            const frame = await browser.evaluate(`captureStudioFrame(${time},${JSON.stringify(primary)},${JSON.stringify(secondary)})`);
            if (!frame.startsWith("data:image/webp")) throw new Error("WebP capture failed");
            frames[`${primary}_${secondary}_${time}`] = frame;
          }
        }
        console.log(`Rendered ${primary} wall equipment`);
      }
    } finally {
      await browser.close();
    }
    await build(asset, frames);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
} else {
  const bundle = await readFile(asset, "utf8");
  if (!bundle.includes(`/* Studio renderer ${hash} */`)) {
    throw new Error("Renderer changed. Run build-studio.mjs --render to regenerate compatibility frames.");
  }
  const frames = JSON.parse(bundle.match(/const studioFrames=(\{.*?\});const studioTimes=/)[1]);
  const keys = sports.flatMap(primary => sports.flatMap(secondary => samples(primary, secondary).map(time => `${primary}_${secondary}_${time}`)));
  if (!keys.every(key => frames[key])) throw new Error("Compatibility frame coverage changed. Regenerate with --render.");
  await build(asset, frames);
}
