import { useEffect, useRef, useState } from "react";
import { AmbientLight, CircleGeometry, DirectionalLight, Mesh, MeshBasicMaterial, OrthographicCamera, Scene, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createCrewClubhouse, createCrewLandscape } from "./clubhouse";
import { createCrewTrack, createCrewTrackBase, crewTrackPoint } from "./crew-track";

export interface CrewSceneModel {
  type: "crew-scene";
  progress: number;
  finish: number | null;
  selected: string | null;
  members: { id: string; name: string; label: string; fraction: number }[];
  reducedMotion: boolean;
}

export function CrewScene({ model, onSelect, onUnavailable }: {
  model: CrewSceneModel;
  onSelect: (id: string) => void;
  onUnavailable: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef(model);
  latest.current = model;
  const fail = useRef(onUnavailable);
  fail.current = onUnavailable;
  const [lanes, setLanes] = useState(false);
  const target = useRef(false);
  target.current = lanes;
  const redraw = useRef<() => void>(() => {});
  const zoom = useRef<(delta: number) => void>(() => {});

  useEffect(() => {
    const element = root.current!;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      fail.current();
      return;
    }
    const scene = new Scene();
    const camera = new OrthographicCamera(-7.25, 7.25, 5, -5, 0.1, 100);
    camera.position.set(-7, 12, 18);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.touchAction = "none";
    element.prepend(renderer.domElement);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 0.35, 0);
    orbit.enablePan = false;
    orbit.minPolarAngle = 0.35;
    orbit.maxPolarAngle = 1.23;
    orbit.minZoom = 0.82;
    orbit.maxZoom = 1.75;
    orbit.update();
    orbit.saveState();
    const sun = new DirectionalLight(0xffefd4, 2.2);
    sun.position.set(-6, 12, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -9;
    sun.shadow.camera.right = sun.shadow.camera.top = 9;
    sun.shadow.normalBias = 0.035;
    const shadow = new Mesh(new CircleGeometry(5.3, 64), new MeshBasicMaterial({ color: 0x445b46, transparent: true, opacity: 0.12 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.y = 0.69;
    shadow.position.set(0.25, -0.56, 0.85);
    scene.add(new AmbientLight(0xf0faf6, 2.35), sun, shadow, createCrewClubhouse(), createCrewLandscape(), createCrewTrackBase());
    let track: ReturnType<typeof createCrewTrack> | undefined;
    let trackKey = "";
    let blend = 0;
    let renderedAt = 0;
    let raf = 0;

    function schedule() {
      if (!raf) raf = requestAnimationFrame(draw);
    }

    function draw(now: number) {
      raf = 0;
      const data = latest.current;
      const end = target.current ? 1 : 0;
      const step = Math.min(40, now - renderedAt) / 290;
      blend = data.reducedMotion ? end : blend + Math.sign(end - blend) * Math.min(step, Math.abs(end - blend));
      renderedAt = now;
      const fractions = data.members.map(member => member.fraction);
      const key = JSON.stringify([data.progress, data.finish, fractions, blend]);
      if (key !== trackKey) {
        if (track) { scene.remove(track); dispose(track); }
        track = createCrewTrack(data.progress, fractions, data.finish, blend);
        scene.add(track);
        trackKey = key;
      }

      function project(point: Vector3) {
        point.project(camera);
        return {
          x: (point.x + 1) * element!.clientWidth / 2,
          y: (1 - point.y) * element!.clientHeight / 2,
        };
      }

      renderer.render(scene, camera);
      const width = 0.78 / Math.max(1, data.members.length);
      const bounds = element!.getBoundingClientRect();
      const occupied: MarkerBounds[] = [];
      const reserve = (node: HTMLElement) => {
        const rect = node.getBoundingClientRect();
        occupied.push({ x: rect.x - bounds.x, y: rect.y - bounds.y, width: rect.width, height: rect.height });
      };
      element!.querySelectorAll<HTMLElement>(".crew-mode, .crew-camera").forEach(reserve);
      element!.querySelectorAll<HTMLElement>("[data-gate]").forEach(marker => {
        const point = project(crewTrackPoint(marker.dataset.gate === "start" ? 0 : data.finish ?? 0).setY(0.01));
        positionMarker(marker, point.x, point.y + 12);
        reserve(marker);
      });
      const pins = element!.querySelectorAll<HTMLElement>("[data-member]");
      pins.forEach((pin, index) => {
        const member = data.members[index];
        if (!member) return;
        const spread = Math.min(1.72, 7 / Math.max(1, data.members.length - 1));
        const team = new Vector3((index - (data.members.length - 1) / 2) * spread, 0.68 + (index % 3) * 0.32, 2.63 + (index % 2) * 0.46);
        const lane = crewTrackPoint(member.fraction, 0.3 - (index + 0.5) * width).setY(0.6);
        const point = project(team.lerp(lane, blend * blend * (3 - 2 * blend)));
        const slot = markerSlot(point, occupied, bounds.width, bounds.height);
        occupied.push(slot);
        positionMarker(pin, slot.x + slot.width / 2, slot.y + slot.height / 2);
      });
      if (blend !== end) schedule();
    }

    function unavailable() { fail.current(); }
    renderer.domElement.addEventListener("webglcontextlost", unavailable);
    orbit.addEventListener("change", schedule);
    const resize = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = element;
      if (!clientWidth || !clientHeight) return;
      camera.top = 7.25 * clientHeight / clientWidth;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      renderer.setSize(clientWidth, clientHeight);
      schedule();
    });
    resize.observe(element);
    redraw.current = schedule;
    zoom.current = delta => {
      if (delta === 0) orbit.reset();
      else camera.zoom = Math.max(orbit.minZoom, Math.min(orbit.maxZoom, camera.zoom + delta));
      camera.updateProjectionMatrix();
      schedule();
    };
    return () => {
      redraw.current = () => {};
      zoom.current = () => {};
      cancelAnimationFrame(raf);
      resize.disconnect();
      orbit.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", unavailable);
      dispose(scene);
      sun.shadow.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  useEffect(() => { redraw.current(); }, [model, lanes]);

  return <div ref={root} className="crew-venue">
    <style>{`
      .crew-venue{height:240px;position:relative;overflow:hidden;color:#203932;font-family:system-ui,sans-serif}
      .crew-venue button{font:inherit;color:inherit;cursor:pointer;border:0}
      .crew-venue .crew-mode,.crew-venue .crew-camera{position:absolute;z-index:2;top:8px;display:flex;gap:3px}
      .crew-venue .crew-mode{left:8px;border-radius:24px;background:#eff4edc7;padding:2px;font-size:12px}
      .crew-venue .crew-mode button{padding:7px 12px;border-radius:20px;background:transparent}
      .crew-venue .crew-mode [aria-pressed=true]{background:white}
      .crew-venue .crew-camera{right:8px;flex-direction:column}
      .crew-venue .crew-camera button{width:34px;height:34px;border-radius:50%;background:#f4f8f0e8}
      .crew-venue .crew-pin,.crew-venue .crew-gate{transform:translate(-50%,-50%);position:absolute}
      .crew-venue .crew-pin{z-index:1;width:27px;height:27px;padding:0;box-sizing:border-box;border:1px solid #e4ebe0;border-radius:50%;background:#294840;color:white;font-size:9px;font-weight:750;box-shadow:0 2px 4px #304a4050}
      .crew-venue .crew-pin[aria-pressed=true]{border:2px solid #f1c54f}
      .crew-venue .crew-gate{pointer-events:none;border-radius:4px;background:#f5f7ee;color:#294840;padding:2px 4px;font-size:9px;font-weight:700;white-space:nowrap}
      .crew-venue button:focus-visible{outline:2px solid #805b12;outline-offset:2px}
    `}</style>
    <div className="crew-mode" aria-label="Track layout">
      <button type="button" aria-pressed={!lanes} onClick={() => setLanes(false)}>Team</button>
      <button type="button" aria-pressed={lanes} onClick={() => setLanes(true)}>Lanes</button>
    </div>
    <div className="crew-camera">
      <button type="button" aria-label="Zoom out" onClick={() => zoom.current(-0.16)}>−</button>
      <button type="button" aria-label="Zoom in" onClick={() => zoom.current(0.16)}>+</button>
      <button type="button" aria-label="Reset camera" onClick={() => zoom.current(0)}>⌂</button>
    </div>
    <span className="crew-gate" data-gate="start">Start</span>
    {model.finish != null && <span className="crew-gate" data-gate="finish">Finish</span>}
    {model.members.map(member => <button key={member.id} type="button" data-member className="crew-pin"
      aria-label={member.label} aria-pressed={member.id === model.selected} onClick={() => onSelect(member.id)}>
      {member.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}
    </button>)}
  </div>;
}

type MarkerBounds = { x: number; y: number; width: number; height: number };
const MARKER_SIZE = 27;
const MARKER_GAP = 3;
const MARKER_STEP = MARKER_SIZE + MARKER_GAP;

function positionMarker(node: HTMLElement, x: number, y: number) {
  node.style.left = x + "px";
  node.style.top = y + "px";
}

function markerSlot(point: { x: number; y: number }, occupied: MarkerBounds[], width: number, height: number): MarkerBounds {
  const x = Math.max(0, Math.min(width - MARKER_SIZE, point.x - MARKER_SIZE / 2));
  const y = Math.max(0, Math.min(height - MARKER_SIZE, point.y - MARKER_SIZE / 2));
  const fits = (left: number, top: number) =>
    left >= 0 && top >= 0 && left + MARKER_SIZE <= width && top + MARKER_SIZE <= height &&
    occupied.every(rect => left + MARKER_STEP <= rect.x || left >= rect.x + rect.width + MARKER_GAP ||
      top + MARKER_STEP <= rect.y || top >= rect.y + rect.height + MARKER_GAP);
  if (fits(x, y)) return { x, y, width: MARKER_SIZE, height: MARKER_SIZE };

  // A crowded start can put all eight lane anchors in the same few pixels.
  // Find the nearest free slot while keeping the controls and gates clear.
  let nearest = { x, y, width: MARKER_SIZE, height: MARKER_SIZE };
  let distance = Infinity;
  for (let top = MARKER_GAP; top + MARKER_SIZE <= height; top += MARKER_STEP) {
    for (let left = MARKER_GAP; left + MARKER_SIZE <= width; left += MARKER_STEP) {
      const offset = (left - x) ** 2 + (top - y) ** 2;
      if (offset < distance && fits(left, top)) {
        nearest = { x: left, y: top, width: MARKER_SIZE, height: MARKER_SIZE };
        distance = offset;
      }
    }
  }
  return nearest;
}

function dispose(root: Scene | ReturnType<typeof createCrewTrack>) {
  root.traverse(object => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      object.material.dispose();
    }
  });
}
