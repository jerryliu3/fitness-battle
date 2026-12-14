import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { studioBrowser } from "./studio-browser.mjs";

const host = new URL("../studio-host/", import.meta.url);
const asset = new URL("../assets/studio/scene.html", import.meta.url);
const anchorsPath = new URL("anchors.json", host);
const sports = ["none", "cycling", "running", "strength"];
const times = [0, 240, 330, 390, 480, 600, 720, 840, 960, 1050, 1110, 1200, 1320];
const [renderer, controller, styles] = await Promise.all(
  ["renderer.js", "scene.js", "scene.css"].map(file => readFile(new URL(file, host), "utf8")),
);
const rendererHash = source => createHash("sha256").update(source.trim()).digest("hex");
const hash = rendererHash(renderer);
async function build(target, frames, anchors) {
  const [left, top] = anchors.clock;
  await writeFile(target, `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Personal Studio</title><style>${styles}</style></head><body>
<div class="art"><canvas width="800" height="1000"></canvas><img class="frame" alt=""><img class="frame" alt=""><div class="ceiling"></div></div>
<svg class="clock" style="left:${left}%;top:${top}%" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="#e9dbc3" stroke="#ac9876" stroke-width="1.4"/><circle cx="20" cy="20" r="14.6" fill="none" stroke="#827967" stroke-width="1.5" stroke-dasharray=".8 6.844" /><path id="hour" d="M20 20v-7" stroke="#34342e" stroke-width="1.8" stroke-linecap="round"/><path id="minute" d="M20 20v-11" stroke="#34342e" stroke-width="1.2" stroke-linecap="round"/><circle cx="20" cy="20" r="1.6" fill="#34342e"/></svg>
<script>
/* Studio renderer ${hash} */
${renderer}\nconst studioFrames=${JSON.stringify(frames)};const studioTimes=${JSON.stringify(times)};\n${controller}</script></body></html>\n`);
}
if (process.argv.includes("--render")) {
  const dir = await mkdtemp(join(tmpdir(), "personal-studio-"));
  const scratch = pathToFileURL(join(dir, "scene.html"));
  try {
    await build(scratch, {}, { clock: [0, 0] });
    const browser = await studioBrowser();
    const frames = {};
    let anchors;
    try {
      await browser.navigate(scratch.href + "?qa&generate");
      for (const primary of sports) {
        for (const secondary of sports) {
          for (const time of times) {
            const frame = await browser.evaluate(`captureStudioFrame(${time},${JSON.stringify(primary)},${JSON.stringify(secondary)})`);
            if (!frame.url.startsWith("data:image/webp")) throw new Error("WebP capture failed");
            anchors = frame.anchors;
            frames[`${primary}_${secondary}_${time}`] = frame.url;
          }
        }
        console.log(`Rendered ${primary} wall equipment`);
      }
    } finally {
      await browser.close();
    }
    await build(asset, frames, anchors);
    await writeFile(anchorsPath, JSON.stringify(anchors, null, 2) + "\n");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
} else {
  const bundle = await readFile(asset, "utf8");
  if (!bundle.includes(`/* Studio renderer ${hash} */`)) {
    throw new Error("Renderer changed. Run build-studio.mjs --render to regenerate compatibility frames.");
  }
  const frames = JSON.parse(bundle.match(/const studioFrames=(\{.*?\});const studioTimes=/)[1]);
  const keys = sports.flatMap(primary => sports.flatMap(secondary => times.map(time => `${primary}_${secondary}_${time}`)));
  if (!keys.every(key => frames[key])) throw new Error("Compatibility frame coverage changed. Regenerate with --render.");
  await build(asset, frames, JSON.parse(await readFile(anchorsPath, "utf8")));
}
