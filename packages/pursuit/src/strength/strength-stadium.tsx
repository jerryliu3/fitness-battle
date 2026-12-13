import { useLayoutEffect, useRef, type CSSProperties } from "react";
import {
  Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera,
  PCFShadowMap, PlaneGeometry, Scene, Vector3, WebGLRenderer,
  type BufferGeometry, type Material,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { formatImmersiveScore, type ArenaSceneLane } from "@fitness-battle/shared";
import { createStrengthStadiumBowl } from "./stadium-bowl";
import { createStrengthStadiumConcourse, createStrengthStadiumFloor } from "./stadium-floor";
import { createStrengthStadiumField } from "./stadium-stations";

export interface StrengthStadiumProps {
  lanes: readonly ArenaSceneLane[];
  roundSeed: string;
  referenceMax: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUnavailable?: () => void;
  controlsBottom?: number;
}

function release(group: Group | Scene) {
  const resources = new Set<BufferGeometry | Material>();
  group.traverse(node => {
    if (!(node instanceof Mesh)) return;
    resources.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) resources.add(material);
  });
  resources.forEach(resource => resource.dispose());
}

const hostStyle: CSSProperties = { position: "relative", height: "100%", overflow: "hidden", background: "#c4d6cd" };

export function StrengthStadium({
  lanes, roundSeed, referenceMax, selectedId, onSelect, onUnavailable, controlsBottom = 0,
}: StrengthStadiumProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const badges = useRef(new Map<string, HTMLButtonElement>());
  const frame = useRef<((props: Pick<StrengthStadiumProps, "lanes" | "roundSeed" | "referenceMax" | "selectedId">) => void) | null>(null);
  const fail = useRef(onUnavailable);
  fail.current = onUnavailable;

  useLayoutEffect(() => {
    const surface = host.current;
    const target = canvas.current;
    if (!surface || !target) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas: target, antialias: true });
    } catch {
      fail.current?.();
      return;
    }
    const onLost = () => fail.current?.();
    target.addEventListener("webglcontextlost", onLost);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const scene = new Scene();
    scene.background = new Color(0xc4d6cd);
    scene.add(createStrengthStadiumConcourse(), createStrengthStadiumFloor(), createStrengthStadiumBowl());
    const ground = new Mesh(new PlaneGeometry(900, 900), new MeshStandardMaterial({ color: 0xb6c9bd, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2;
    ground.receiveShadow = true;
    scene.add(ground, new HemisphereLight(0xf5fbff, 0x7a8170, 1.8));
    const key = new DirectionalLight(0xffeed7, 2.1);
    key.position.set(-110, 180, 100);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = key.shadow.camera.bottom = -120;
    key.shadow.camera.right = key.shadow.camera.top = 120;
    key.shadow.camera.far = 600;
    key.shadow.normalBias = 0.14;
    scene.add(key);

    const camera = new OrthographicCamera(-120, 120, 75, -75, 0.1, 800);
    camera.position.set(0, 116, 163);
    const controls = new OrbitControls(camera, target);
    controls.enablePan = false;
    controls.minZoom = 0.75;
    controls.maxZoom = 5;
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.update();
    const field = createStrengthStadiumField();
    scene.add(field.group);
    let stations: ReturnType<typeof field.update> = [];
    const towardCamera = new Vector3();
    const point = new Vector3();
    const draw = () => {
      renderer.render(scene, camera);
      towardCamera.copy(camera.position).sub(controls.target);
      towardCamera.y = 0;
      towardCamera.normalize();
      for (const { athlete, object } of stations) {
        const badge = badges.current.get(athlete.id);
        if (!badge) continue;
        point.copy(object.position).addScaledVector(towardCamera, object.scale.x * 0.3).project(camera);
        badge.style.left = `${(point.x + 1) * 50}%`;
        badge.style.top = `${(1 - point.y) * 50}%`;
        badge.hidden = Math.abs(point.x) > 0.95 || Math.abs(point.y) > 0.95;
      }
    };
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = surface;
      if (!width || !height) return;
      const aspect = width / height;
      const span = Math.max(242, 128 * aspect);
      camera.left = -span / 2;
      camera.right = span / 2;
      camera.top = span / aspect / 2;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    controls.addEventListener("change", draw);
    frame.current = (model) => {
      stations = field.update(
        model.lanes.filter(lane => !lane.ghost).map(lane => ({ ...lane, value: lane.mystery ? null : lane.value })),
        model.roundSeed, model.selectedId, model.referenceMax,
      );
      draw();
    };
    resize();
    return () => {
      frame.current = null;
      observer.disconnect();
      controls.dispose();
      scene.remove(field.group);
      field.dispose();
      release(scene);
      renderer.dispose();
      target.removeEventListener("webglcontextlost", onLost);
    };
  }, []);

  useLayoutEffect(() => {
    frame.current?.({ lanes, roundSeed, referenceMax, selectedId });
  }, [lanes, roundSeed, referenceMax, selectedId]);

  return (
    <div style={hostStyle}>
      <style>{`@media(max-width:600px){.strength-station-value{display:none}}`}</style>
      <div ref={host} style={{ position: "absolute", inset: `0 0 ${controlsBottom}px` }}>
        <canvas ref={canvas} aria-label="Strength Stadium" style={{ width: "100%", height: "100%", display: "block", touchAction: "none" }} />
        {lanes.filter(lane => !lane.ghost).map(lane => (
          <button key={lane.id} type="button" ref={element => {
            if (element) badges.current.set(lane.id, element);
            else badges.current.delete(lane.id);
          }} onClick={() => onSelect(lane.id)} aria-label={`${lane.name}, ${lane.mystery ? "No recorded volume" : formatImmersiveScore(lane.value, "hrs")}`}
          aria-pressed={lane.id === selectedId} style={{
            position: "absolute", transform: "translate(-50%, 2px)", whiteSpace: "nowrap",
            padding: "3px 7px", font: "11px system-ui", borderRadius: "999px",
            border: "1px solid #b7c4ba", color: "#24352d",
            background: lane.id === selectedId ? "#f2d486" : "#f9fbf7",
          }}>
            {lane.initials}<span className="strength-station-value"> · {lane.mystery ? "—" : formatImmersiveScore(lane.value, "hrs")}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
