/* The bridge accepts visual state only: equipment, time and rendering lifecycle. */
const canvas = document.querySelector("canvas");
const frames = [...document.querySelectorAll(".frame")];
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const query = new URLSearchParams(location.search);
let studio;
let lost = false;
let visible = true;
let state = { primary: "cycling", secondary: "running", active: true, reduced: false, minutes: null };
let displayed = 0;
let frameRequest = 0;
let lastFrame = "";
const allowed = new Set(["cycling", "running", "strength", "none"]);

function report(mode) {
  document.documentElement.dataset.renderer = mode;
}

async function showCompatibility(minutes) {
  const upperIndex = studioTimes.findIndex(time => time > minutes);
  const index = upperIndex < 0 ? studioTimes.length - 1 : upperIndex - 1;
  const start = studioTimes[index];
  const end = studioTimes[index + 1] ?? 1440;
  const prefix = state.primary + "_" + state.secondary + "_";
  const sources = [studioFrames[prefix + start], studioFrames[prefix + (end % 1440)]];
  if (!sources.every(Boolean)) { report("unavailable"); return; }
  const request = ++frameRequest;
  const pair = sources.join("|");
  if (pair !== lastFrame) {
    const images = sources.map(src => Object.assign(new Image(), { src }));
    try { await Promise.all(images.map(image => image.decode())); }
    catch { if (request === frameRequest) report("unavailable"); return; }
    if (request !== frameRequest) return;
    frames.forEach((image, i) => { image.src = images[i].src; });
    lastFrame = pair;
  }
  frames[1].style.opacity = (minutes - start) / (end - start);
  report("compatibility");
}

function draw(force = false) {
  if (!state.active || !visible || document.hidden) return;
  const now = new Date();
  const minutes = state.minutes ?? (now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60);
  updateClock(minutes);
  const animate = !state.reduced && !motionPreference.matches;
  if (!force && !animate && displayed === Math.floor(minutes)) return;
  displayed = Math.floor(minutes);
  if (query.has("compat") || lost) { void showCompatibility(minutes); return; }
  try {
    studio ??= new LiveStudio(canvas);
    studio.render(minutes, state.primary, state.secondary, animate ? performance.now() / 1000 : 0);
    report("live");
  } catch (error) {
    console.error(error);
    lost = true;
    void showCompatibility(minutes);
  }
}

function updateClock(minutes) {
  document.querySelector("#hour").style.rotate = (minutes / 2 % 360) + "deg";
  document.querySelector("#minute").style.rotate = (minutes * 6 % 360) + "deg";
}

window.setStudio = next => {
  state = {
    primary: allowed.has(next.primary) ? next.primary : state.primary,
    secondary: allowed.has(next.secondary) ? next.secondary : state.secondary,
    active: next.active ?? state.active,
    reduced: next.reduced ?? state.reduced,
    minutes: next.minutes === null ? null : Number.isFinite(next.minutes)
      ? ((next.minutes % 1440) + 1440) % 1440 : state.minutes,
  };
  draw(true);
};

canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  lost = true;
  draw(true);
});
canvas.addEventListener("webglcontextrestored", () => {
  ++frameRequest;
  studio = undefined;
  lost = false;
  draw(true);
});
document.addEventListener("visibilitychange", () => draw(true));
motionPreference.addEventListener("change", () => draw(true));
if (window.IntersectionObserver) {
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) draw(true);
  }).observe(canvas);
}
const interval = setInterval(draw, 900);
window.addEventListener("pagehide", event => {
  if (event.persisted) return;
  clearInterval(interval);
  studio?.gl.getExtension("WEBGL_lose_context")?.loseContext();
}, { once: true });

if (query.has("qa")) {
  window.captureStudioFrame = (minutes, primary, secondary) => {
    studio ??= new LiveStudio(canvas);
    const start = performance.now();
    const anchors = studio.render(minutes, primary, secondary);
    studio.gl.finish();
    const wallMs = performance.now() - start;
    const output = document.createElement("canvas");
    output.width = 480;
    output.height = 600;
    output.getContext("2d").drawImage(canvas, 0, 0, 480, 600);
    return { anchors, wallMs, url: output.toDataURL("image/webp", .78) };
  };
}
if (!query.has("generate") && location.hash !== "#native" && window.parent === window) draw(true);
window.addEventListener("message", event => {
  if (event.source === window.parent && event.data?.studio) window.setStudio(event.data.studio);
});
