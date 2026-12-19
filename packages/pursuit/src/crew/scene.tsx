import { useEffect, useRef } from "react";
import { AmbientLight, CircleGeometry, DirectionalLight, Mesh, MeshBasicMaterial, OrthographicCamera, Raycaster, Scene, TOUCH, Vector2, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createCrewClubhouse, createCrewLandscape } from "./clubhouse";
import { CREW_TRACK_SURFACE, createCrewTrack, createCrewTrackBase, crewTrackPoint } from "./crew-track";

export type CrewSceneMember = {
  id: string;
  name: string;
  label: string;
  fraction: number;
  avatarUrl?: string | null;
};

export type CrewSceneTrackSegment = {
  id: string;
  start: number;
  fraction: number;
  color: string;
};

export interface CrewSceneModel {
  type: "crew-scene";
  progress: number;
  finish: number | null;
  selected: string | null;
  highlightMemberId?: string | null;
  members: CrewSceneMember[];
  trackSegments?: CrewSceneTrackSegment[];
  reducedMotion: boolean;
  lanes?: boolean;
  profileAction?: boolean;
  comparisonOpen?: boolean;
}

export function CrewScene({ model, onSelect, onViewProfile, onToggleComparison, onUnavailable }: {
  model: CrewSceneModel;
  onSelect: (id: string | null) => void;
  onViewProfile: (id: string) => void;
  onToggleComparison: () => void;
  onUnavailable: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const sceneTap = useRef<{ id: number; x: number; y: number } | null>(null);
  const profileButton = useRef<HTMLButtonElement>(null);
  const selected = model.profileAction ? model.members.find(member => member.id === model.selected) : undefined;
  const latest = useRef(model);
  latest.current = model;
  const fail = useRef(onUnavailable);
  fail.current = onUnavailable;
  const trackAt = useRef<(x: number, y: number) => boolean>(() => false);
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const blockScroll = (event: WheelEvent) => {
      if (element.contains(event.target as Node)) event.preventDefault();
    };
    element.addEventListener("wheel", blockScroll, { passive: false });
    return () => element.removeEventListener("wheel", blockScroll);
  }, []);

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
    const cameraSpan = 6.95;
    const camera = new OrthographicCamera(-cameraSpan, cameraSpan, 5, -5, 0.1, 100);
    camera.position.set(-7, 12, 18);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.touchAction = "none";
    element.prepend(renderer.domElement);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 0.35, 0);
    orbit.enablePan = false;
    orbit.touches.ONE = TOUCH.ROTATE;
    orbit.touches.TWO = TOUCH.DOLLY_PAN;
    orbit.minPolarAngle = 0.35;
    orbit.maxPolarAngle = 1.23;
    orbit.minZoom = 0.82;
    orbit.maxZoom = 1.75;
    orbit.update();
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
    const clubhouse = createCrewClubhouse();
    const landscape = createCrewLandscape();
    const base = createCrewTrackBase();
    scene.add(new AmbientLight(0xf0faf6, 2.35), sun, shadow, clubhouse, landscape, base);
    const ray = new Raycaster();
    const position = new Vector2();
    trackAt.current = (x, y) => {
      const bounds = renderer.domElement.getBoundingClientRect();
      position.set((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2);
      ray.setFromCamera(position, camera);
      // The solid scene can obscure the lane, but its decorative stripes never block a tap.
      const lane = base.getObjectByName(CREW_TRACK_SURFACE)!;
      return ray.intersectObjects([lane, clubhouse, landscape], true)[0]?.object === lane;
    };
    let track: ReturnType<typeof createCrewTrack> | undefined;
    let trackKey = "";
    let blend = Number(latest.current.lanes === true);
    let destination = blend;
    let renderedAt = 0;
    let raf = 0;

    function schedule() {
      if (!raf) raf = requestAnimationFrame(draw);
    }

    function draw(now: number) {
      raf = 0;
      const data = latest.current;
      const end = Number(data.lanes === true);
      if (end !== destination) {
        renderedAt = now;
        destination = end;
      }
      const step = (now - renderedAt) / 290;
      blend = data.reducedMotion ? end : blend + Math.sign(end - blend) * Math.min(step, Math.abs(end - blend));
      renderedAt = now;
      const lap = (fraction: number) => Math.min(1, fraction / (data.finish || 1));
      const progress = lap(data.progress);
      const fractions = data.members.map(member => lap(member.fraction));
      const highlightMemberId = data.highlightMemberId ?? data.selected ?? null;
      const trackSegments = (data.trackSegments ?? []).map(segment => {
        const arcStart = lap(segment.start);
        const arcEnd = lap(segment.start + segment.fraction);
        return { ...segment, start: arcStart, fraction: Math.max(0, arcEnd - arcStart) };
      });
      const key = JSON.stringify([progress, fractions, blend, highlightMemberId, trackSegments, data.members.map(m => m.id)]);
      if (key !== trackKey) {
        if (track) { scene.remove(track); dispose(track); }
        track = createCrewTrack(progress, fractions, blend, {
          segments: trackSegments,
          highlightId: highlightMemberId,
          memberIds: data.members.map(member => member.id),
        });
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
      const laneWidth = 0.78 / Math.max(1, data.members.length);
      const bounds = element!.getBoundingClientRect();
      const occupied: MarkerBounds[] = [];
      const pins = Array.from(element!.querySelectorAll<HTMLElement>("[data-member]"));
      const selectedIndex = data.profileAction ? data.members.findIndex(member => member.id === data.selected) : -1;
      const order = pins.map((_, index) => index);
      if (selectedIndex >= 0) {
        order.splice(selectedIndex, 1);
        order.unshift(selectedIndex);
      }
      order.forEach(index => {
        const pin = pins[index];
        if (!pin) return;
        const fraction = fractions[index];
        if (fraction == null) return;
        const twoRows = data.members.length > 5;
        const rowSize = twoRows ? Math.ceil(data.members.length / 2) : data.members.length;
        const front = index >= rowSize;
        const columns = front ? data.members.length - rowSize : rowSize;
        const column = index % rowSize;
        const spread = Math.min(1.72, 7 / Math.max(1, columns - 1));
        const team = new Vector3(
          (column - (columns - 1) / 2) * spread + (twoRows ? front ? 0.28 : -0.28 : 0),
          twoRows && !front ? 1.5 : 0.68 + (column % 2) * 0.24,
          front ? 3.04 : twoRows ? 2.15 : 2.68,
        );
        const lane = crewTrackPoint(fraction, 0.3 - (index + 0.5) * laneWidth).setY(0.6);
        const point = project(fraction > 0 ? team.lerp(lane, blend * blend * (3 - 2 * blend)) : team);
        const slot = markerSlot(point, occupied, bounds.width, bounds.height);
        occupied.push(slot);
        const center = slot.x + slot.width / 2;
        positionMarker(pin, center, slot.y + slot.height / 2);
        const profile = profileButton.current;
        if (index !== selectedIndex || !profile) return;
        const width = profile.offsetWidth;
        const height = profile.offsetHeight;
        const x = Math.max(3, Math.min(bounds.width - width - 3, center - width / 2));
        const below = slot.y + slot.height + 5;
        const y = below + height <= bounds.height ? below : slot.y - height - 5;
        occupied.push({ x, y, width, height });
        positionMarker(profile, x + width / 2, y + height / 2);
        profile.style.visibility = "visible";
      });
      if (blend !== end) schedule();
    }

    function unavailable() { fail.current(); }
    renderer.domElement.addEventListener("webglcontextlost", unavailable);
    orbit.addEventListener("change", schedule);
    const resize = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = element;
      if (!clientWidth || !clientHeight) return;
      camera.top = cameraSpan * clientHeight / clientWidth;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      renderer.setSize(clientWidth, clientHeight);
      schedule();
    });
    resize.observe(element);
    redraw.current = schedule;
    return () => {
      redraw.current = () => {};
      trackAt.current = () => false;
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
  useEffect(() => { redraw.current(); }, [model]);

  return <div ref={root} className="crew-venue"
    onPointerDownCapture={event => {
      sceneTap.current = event.isPrimary && event.button === 0 && event.target instanceof HTMLCanvasElement
        ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    }}
    onPointerMoveCapture={event => {
      const start = sceneTap.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) sceneTap.current = null;
    }}
    onPointerCancelCapture={() => { sceneTap.current = null; }}
    onPointerUpCapture={event => {
      const start = sceneTap.current;
      sceneTap.current = null;
      if (start?.id !== event.pointerId || !(event.target instanceof HTMLCanvasElement) ||
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
      if (model.selected) onSelect(null);
      if (model.comparisonOpen !== undefined && trackAt.current(event.clientX, event.clientY)) onToggleComparison();
    }}
  >
    <style>{`
      .crew-venue{height:310px;position:relative;overflow:hidden;touch-action:none;overscroll-behavior:contain;color:#203932;font-family:system-ui,sans-serif}
      .crew-venue button{font:inherit;color:inherit;cursor:pointer;border:0}
      .crew-venue .crew-pin,.crew-venue .crew-profile{transform:translate(-50%,-50%);position:absolute}
      .crew-venue .crew-pin{z-index:1;width:27px;height:27px;padding:0;box-sizing:border-box;border:1px solid #e4ebe0;border-radius:50%;background:#294840;color:white;font-size:9px;font-weight:750;box-shadow:0 2px 4px #304a4050;overflow:hidden;display:flex;align-items:center;justify-content:center}
      .crew-venue .crew-pin img{width:100%;height:100%;object-fit:cover;display:block}
      .crew-venue .crew-pin[aria-pressed=true]{border:2px solid #f1c54f}
      .crew-venue .crew-profile{z-index:2;visibility:hidden;padding:5px 8px;border:1px solid #ffffffa8;border-radius:14px;background:#f4f8f0bd;backdrop-filter:blur(9px);-webkit-backdrop-filter:blur(9px);color:#203932;font-size:10px;font-weight:650;white-space:nowrap;box-shadow:0 1px 4px #304a402b}
      .crew-venue .crew-track-action:not(:focus-visible){position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden;padding:0}
      .crew-venue .crew-track-action{position:absolute;top:8px;left:8px;z-index:3}
      .crew-venue button:focus-visible{outline:2px solid #805b12;outline-offset:2px}
    `}</style>
    {model.comparisonOpen !== undefined && <button type="button" className="crew-track-action"
      aria-expanded={model.comparisonOpen} onClick={onToggleComparison}>
      Weekly track breakdown
    </button>}
    {model.members.map(member => <button key={member.id} type="button" data-member className="crew-pin"
      aria-label={member.label} aria-pressed={member.id === model.selected} onClick={() => onSelect(member.id)}>
      {member.avatarUrl ? <img src={member.avatarUrl} alt="" /> : member.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}
    </button>)}
    {selected && <button type="button" ref={profileButton} className="crew-profile"
      aria-label={`View profile for ${selected.name}`} onClick={() => onViewProfile(selected.id)}>
      View profile
    </button>}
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
