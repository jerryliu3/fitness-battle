/* The host exchanges only visual state and projected geometry with Home. */
const canvas = document.querySelector("canvas");
const frames = [...document.querySelectorAll(".frame")];
const clock = document.querySelector(".clock");
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const query = new URLSearchParams(location.search);
const ambient = studioAmbient();
const wide = [0, 0, 1, 0];
const rawWide = matmul(perspective(44 * Math.PI / 180, 800 / 900, .1, 110), look(baseEye, add(baseEye, direction)));
for (let i = 0; i < 16; i += 4) rawWide[i + 1] = rawWide[i + 1] * (900 / 1280) + rawWide[i + 3] * (1 - 900 / 1280);
const wideAnchors = studioPoints.map(point => project(rawWide, point));
const widePanes = glazing(rawWide);
const art = document.querySelector(".art");
const pinTitles = ["Latest activity", "Weekly training", "Recovery", "Daily Rhythm", "Competition"];
const pinMarkup = title =>
  `<span class="pin-symbol" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 12h8m-4-4v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span><span class="pin-title">${title}</span>`;
function createStudioPin(title, { clockAnchor = false } = {}) {
  const el = document.createElement("div");
  el.className = clockAnchor ? "pin pin--clock-anchor" : "pin";
  el.style.setProperty("--label-w", Math.max(62, Math.ceil(title.length * 5.7 + 22)) + "px");
  el.innerHTML = pinMarkup(title);
  el.setAttribute("aria-hidden", "true");
  art.appendChild(el);
  return el;
}
const pins = pinTitles.map((title, i) => createStudioPin(title, { clockAnchor: i === 0 }));
const maskStops = Array.from({ length: 17 }, (_, i) => {
  const t = i / 16;
  const alpha = 1 - t*t*t*(t*(6*t-15)+10);
  return `rgba(0,0,0,${alpha.toFixed(5)}) ${(65 + 35 * t).toFixed(4)}%`;
});
art.style.setProperty("--floor-mask", `linear-gradient(to bottom,#000 0%,${maskStops.join(",")})`);
const sampleCanvas = document.createElement("canvas");
sampleCanvas.width = 48;
sampleCanvas.height = 60;
const sampler = sampleCanvas.getContext("2d", { willReadFrequently: true });
let floor = [174, 140, 103];
let sampled = "";
let paletteTime = -Infinity;
let studio;
let lost = false;
let visible = true;
let released = false;
let displayed = -1;
let animationFrame = 0;
let pose = wide;
let move = null;
let requestId = 0;
let pendingPair;
let currentPair;
let published;
let state = { primary: "cycling", secondary: "running", active: false, reduced: false, minutes: null, selected: 3, focus: null };
const allowed = new Set(["cycling", "running", "strength", "none"]);

function currentMinutes() {
  const now = new Date();
  return state.minutes ?? (now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60);
}
const nightScene = minutes => minutes < 300 || minutes >= 1050;
const isActive = () => !released && state.active && visible && !document.hidden;
const canMove = () => !state.reduced && !motionPreference.matches;

function clockAndGeometry(anchors, panes, mode, minutes) {
  const [x, y] = anchors[0];
  clock.style.left = x + "%";
  clock.style.top = y + "%";
  clock.style.visibility = x > 3 && x < 97 && y > 3 && y < 81 ? "visible" : "hidden";
  clock.querySelector("#hour").style.rotate = (minutes / 2 % 360) + "deg";
  clock.querySelector("#minute").style.rotate = (minutes * 6 % 360) + "deg";
  const isNight = nightScene(minutes);
  art.classList.toggle("night", isNight);
  const selectedIdx = state.selected;
  pins.forEach((pin, i) => {
    const [px, py] = anchors[i];
    const visiblePin = mode !== "loading" && px >= 3 && px <= 97 && py >= 3 && py <= 81;
    const isSel = i === selectedIdx;
    const clampedX = isSel ? Math.max(16, Math.min(84, px)) : px;
    pin.style.left = clampedX + "%";
    pin.style.top = py + "%";
    pin.style.visibility = visiblePin ? "visible" : "hidden";
    pin.classList.toggle("selected", isSel);
  });
  ambient.project(panes);
  document.documentElement.dataset.renderer = mode;
  const next = { anchors, floor, night: isNight, mode };
  const message = JSON.stringify(next);
  if (published === message) return;
  published = message;
  window.ReactNativeWebView?.postMessage(message);
  if (window.parent !== window) window.parent.postMessage({ studioFrame: next }, "*");
  if (query.has("qa")) window.studioFrame = next;
}

function sampleFloor(mode, minutes) {
  const key = [mode, state.primary, state.secondary, Math.floor(minutes)].join("/");
  if (key === sampled || performance.now() - paletteTime < 900 || !sampler) return;
  try {
    if (mode === "live") sampler.drawImage(canvas, 0, 0, 48, 60);
    else {
      frames.forEach((img, index) => {
        sampler.globalAlpha = index ? Number(img.style.opacity) : 1;
        sampler.drawImage(img, img.naturalWidth * 2/9, 0, img.naturalWidth * 5/9, img.naturalHeight, 0, 0, 48, 60);
      });
      sampler.globalAlpha = 1;
    }
    const data = sampler.getImageData(0, 48, 48, 10).data;
    const channels = [[], [], []];
    for (let i = 0; i < data.length; i += 4) {
      for (let channel = 0; channel < 3; channel++) channels[channel].push(data[i + channel]);
    }
    floor = channels.map(channel => channel.sort((a,b) => a-b)[channel.length >> 1]);
    sampled = key;
    paletteTime = performance.now();
  } catch {
    sampler.globalAlpha = 1;
  }
}

function compatibility(minutes, camera) {
  const prefix = state.primary + "_" + state.secondary + "_";
  const times = state.primary === "cycling" && state.secondary === "running" ? studioTimes.featured : studioTimes.standard;
  const next = times.findIndex(time => time > minutes);
  const start = times[(next < 0 ? times.length : next) - 1];
  const end = times[next] ?? 1440;
  const pair = prefix + start;
  if (pair !== currentPair && pair !== pendingPair) {
    const request = ++requestId;
    pendingPair = pair;
    const images = [start, end % 1440].map(time =>
      Object.assign(new Image(), { src: studioFrames[prefix + time] }));
    Promise.all(images.map(image => image.decode())).then(() => {
      if (request !== requestId) return;
      frames.forEach((frame, i) => { frame.src = images[i].src; });
      currentPair = pair;
      pendingPair = undefined;
      draw(true);
    }).catch(() => {
      if (request !== requestId) return;
      pendingPair = undefined;
      document.documentElement.dataset.renderer = "unavailable";
    });
  }
  if (pair === currentPair) frames[1].style.opacity = (minutes - start) / (end - start);
  const [, , scale, dx] = camera;
  for (const frame of frames) frame.style.transform = `translateX(${dx/1.8}%) scale(${scale})`;
  const point = ([x,y]) => [(x-50)*scale+50+dx, (y-15.625)*scale+15.625];
  if (pair === currentPair) sampleFloor("compatibility", minutes);
  clockAndGeometry(wideAnchors.map(point), widePanes.map(pane => pane.map(point)),
    currentPair ? "compatibility" : "loading", minutes);
}

function cameraAt(now) {
  if (!move) return pose;
  const t = Math.min(1, (now - move.start) / 650);
  pose = mix(move.from, move.to, t*t*(3-2*t));
  if (t === 1) move = null;
  return pose;
}

function draw(force = false) {
  if (!isActive()) return;
  const now = performance.now();
  const minutes = currentMinutes();
  const animated = canMove();
  if (!force && !animated && displayed === Math.floor(minutes)) return;
  displayed = Math.floor(minutes);
  const camera = cameraAt(now);
  if (query.has("compat") || lost) compatibility(minutes, camera);
  else try {
    studio ??= new LiveStudio(canvas);
    studio.setFocus(camera);
    const anchors = studio.render(minutes, state.primary, state.secondary, animated ? now / 1000 : 0);
    if (!move) sampleFloor("live", minutes);
    clockAndGeometry(anchors, studio.windowPanes(), "live", minutes);
  } catch (error) {
    console.warn("Personal Studio switched to compatibility rendering", error);
    lost = true;
    compatibility(minutes, camera);
  }
  if (move && !animationFrame) {
    animationFrame = requestAnimationFrame(() => {
      animationFrame = 0;
      draw(true);
    });
  }
}

function refreshLifecycle() {
  ambient.setRunning(isActive() && canMove() && state.minutes === null);
  if (!isActive()) {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
  } else draw(true);
}

function updateFocus(animate) {
  const now = performance.now();
  const target = focusPose(canMove() ? state.focus : null, wideAnchors);
  const current = cameraAt(now);
  if (animate && canMove() && isActive() && current.some((value,i) => value !== target[i])) {
    move = { from: current, to: target, start: now };
  } else {
    pose = target;
    move = null;
  }
}

window.setStudio = next => {
  if (typeof next.titleAlpha === "number") {
    document.documentElement.style.setProperty("--title-scene-alpha", String(next.titleAlpha));
  }
  const previous = state;
  state = {
    primary: allowed.has(next.primary) ? next.primary : state.primary,
    secondary: allowed.has(next.secondary) ? next.secondary : state.secondary,
    active: next.active ?? state.active,
    reduced: next.reduced ?? state.reduced,
    minutes: next.minutes === null ? null : Number.isFinite(next.minutes)
      ? ((next.minutes % 1440) + 1440) % 1440 : state.minutes,
    focus: next.focus === null || (Number.isInteger(next.focus) && next.focus >= 0 && next.focus < 5) ? next.focus : state.focus,
    selected: Number.isInteger(next.selected) && next.selected >= 0 && next.selected < 5
      ? next.selected
      : (Number.isInteger(next.focus) && next.focus >= 0 && next.focus < 5 ? next.focus : state.selected),
  };
  const sceneChanged = previous.primary !== state.primary || previous.secondary !== state.secondary ||
    previous.active !== state.active || previous.reduced !== state.reduced ||
    previous.minutes !== state.minutes || previous.focus !== state.focus ||
    previous.selected !== state.selected;
  if (previous.focus !== state.focus || previous.reduced !== state.reduced) updateFocus(previous.focus !== state.focus);
  if (sceneChanged) refreshLifecycle();
};

canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  lost = true;
  draw(true);
});
canvas.addEventListener("webglcontextrestored", () => {
  ++requestId;
  pendingPair = undefined;
  studio = undefined;
  lost = false;
  draw(true);
});
document.addEventListener("visibilitychange", refreshLifecycle);
motionPreference.addEventListener("change", () => { updateFocus(false); refreshLifecycle(); });
const observer = new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  refreshLifecycle();
});
observer.observe(canvas);
const interval = setInterval(() => { if (!move) draw(); }, 1400);
window.addEventListener("pagehide", event => {
  if (event.persisted) return;
  released = true;
  refreshLifecycle();
  observer.disconnect();
  clearInterval(interval);
  studio?.gl.getExtension("WEBGL_lose_context")?.loseContext();
}, { once: true });

if (query.has("qa")) {
  window.captureStudioFrame = (minutes, primary, secondary) => {
    canvas.width = 1440;
    canvas.height = 1280;
    studio ??= new LiveStudio(canvas);
    studio.setFocus(wide, true);
    studio.render(minutes, primary, secondary);
    const output = document.createElement("canvas");
    output.width = 864;
    output.height = 768;
    output.getContext("2d").drawImage(canvas, 0, 0, 864, 768);
    return output.toDataURL("image/webp", .82);
  };
}
if (!query.has("generate") && location.hash !== "#native" && window.parent === window) window.setStudio({ active: true });
window.addEventListener("message", event => {
  if (event.source === window.parent && event.data?.studio) window.setStudio(event.data.studio);
});
