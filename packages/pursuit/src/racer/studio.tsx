"use client";

import {
  AVATAR_BOTTOMS,
  AVATAR_BUILDS,
  AVATAR_CLOTH_SWATCHES,
  AVATAR_HAIRS,
  AVATAR_HAIR_SWATCHES,
  AVATAR_SKIN_SWATCHES,
  AVATAR_TOPS,
  DEFAULT_AVATAR_RECIPE,
  Spring,
  clampDt,
  type AvatarRecipe,
  type AvatarRecipeColors,
} from "@fitness-battle/shared";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Avatar } from "./shared/avatar.js";
import { bakeRacerStrideFrames } from "./bake-glb";
import { loadRacerAssets } from "./loader";
import { recipeToLook } from "./racer-avatar";
import type { Mode } from "./wardrobe";

export interface RacerStudioProps {
  initialRecipe?: AvatarRecipe | null;
  assetsBaseUrl?: string;
  onSave: (payload: {
    recipe: AvatarRecipe;
    headshotJpegBase64: string;
    glbBase64?: string;
    glbFramesBase64?: string[];
  }) => void;
  onCancel?: () => void;
  onUnavailable?: () => void;
}

type TabId = "body" | "head" | "clothes";

const LABELS: Record<string, string> = {
  regular: "Regular",
  broad: "Broad",
  short: "Short",
  crop: "Textured",
  tail: "Ponytail",
  long: "Long",
  tee: "T-shirt",
  jacket: "Jacket",
  shorts: "Shorts",
  tights: "Tights",
  joggers: "Joggers",
};

const MODES: { id: Mode; label: string }[] = [
  { id: "stand", label: "Stand" },
  { id: "run", label: "Run" },
  { id: "ride", label: "Ride" },
  { id: "drive", label: "Drive" },
];

const OPTION_IMAGE = (kind: string, id: string, base: string) =>
  `${base.replace(/\/$/, "")}/options/${kind}-${id}.png`;

export function RacerStudio({
  initialRecipe,
  assetsBaseUrl = "/avatar",
  onSave,
  onCancel,
  onUnavailable,
}: RacerStudioProps) {
  const [recipe, setRecipe] = useState<AvatarRecipe>(
    () => initialRecipe ?? DEFAULT_AVATAR_RECIPE,
  );
  const [mode, setMode] = useState<Mode>("run");
  const [tab, setTab] = useState<TabId>("body");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<Avatar | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const yawRef = useRef(0.45);
  const dragRef = useRef<{ active: boolean; x: number }>({ active: false, x: 0 });
  const modeRef = useRef<Mode>(mode);
  const recipeRef = useRef<AvatarRecipe>(recipe);
  modeRef.current = mode;
  recipeRef.current = recipe;

  useEffect(() => {
    const host = stageRef.current;
    if (!host) return;
    let disposed = false;
    let raf = 0;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      setError("3D avatar preview is unavailable on this device.");
      onUnavailable?.();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    host.replaceChildren(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
    cameraRef.current = camera;

    const sun = new THREE.DirectionalLight("#fff0d8", 2.4);
    sun.position.set(2.4, 3.8, 2.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);
    scene.add(new THREE.HemisphereLight("#cfe0ff", "#d99a72", 1.35));

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.6, 48),
      new THREE.ShadowMaterial({ opacity: 0.18 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let envTexture: THREE.CubeTexture | null = null;
    loadRacerAssets(assetsBaseUrl)
      .then((assets) => {
        if (disposed) return;
        envTexture = assets.createEnvironment();
        scene.environment = envTexture;
        const avatar = new Avatar(recipeToLook(recipeRef.current));
        avatar.detail = "near";
        avatar.seed = 0;
        avatar.set(recipeToLook(recipeRef.current), modeRef.current);
        scene.add(avatar.mount);
        avatarRef.current = avatar;
        setReady(true);

        const initialFrame = avatar.frame();
        const yawSpring = new Spring(yawRef.current, 0.1);
        const radiusSpring = new Spring(
          modeRef.current === "drive" || modeRef.current === "ride" ? 3.9 : 3.2,
          0.14,
        );
        const targetYSpring = new Spring(initialFrame.top * 0.52, 0.14);
        const liftSpring = new Spring(
          modeRef.current === "drive" ? 1.15 : 0.35,
          0.14,
        );
        let lastNow = performance.now();
        let simTime = 0;
        const tick = (now: number) => {
          if (disposed) return;
          const dt = clampDt(now - lastNow);
          lastNow = now;
          simTime += dt;
          const m = modeRef.current;
          const dist = m === "run" ? simTime * 2.1 : m === "ride" ? simTime * 6.5 : 0;
          avatar.pose({
            time: simTime,
            dist,
            phase: m === "run" ? ((dist / 1.4) % 1 + 1) % 1 : 0,
            look: 0,
            lean: 0,
            crank: simTime * 9,
          });
          const f = avatar.frame();
          const targetY = targetYSpring.to(f.top * 0.52, dt);
          const radius = radiusSpring.to(
            m === "drive" || m === "ride" ? 3.9 : 3.2,
            dt,
          );
          const lift = liftSpring.to(m === "drive" ? 1.15 : 0.35, dt);
          const az = yawSpring.to(yawRef.current, dt);
          camera.position.set(
            Math.sin(az) * radius,
            targetY + lift,
            Math.cos(az) * radius,
          );
          camera.lookAt(0, targetY, f.cz * 0.35);
          renderer.render(scene, camera);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => {
        if (disposed) return;
        setError("Could not load 3D avatar assets.");
        onUnavailable?.();
      });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      avatarRef.current?.mat.dispose();
      envTexture?.dispose();
      renderer.dispose();
    };
  }, [assetsBaseUrl, onUnavailable]);

  useEffect(() => {
    const avatar = avatarRef.current;
    if (!avatar) return;
    avatar.set(recipeToLook(recipe), mode);
  }, [recipe, mode]);

  function setColor(key: keyof AvatarRecipeColors, hex: string) {
    setRecipe((prev) => ({
      ...prev,
      colors: { ...prev.colors, [key]: hex.toLowerCase() },
    }));
  }

  /** Option A: capture a crisp square JPEG headshot directly from the live 3D head bone. */
  function captureHeadshotAndSave() {
    const avatar = avatarRef.current;
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    if (!avatar || !renderer || !scene || saving) return;
    setSaving(true);
    try {
      const prevMode = modeRef.current;
      avatar.set(recipeToLook(recipe), "stand");
      avatar.pose({ time: 0.4, dist: 0, phase: 0, look: 0, lean: 0 });
      avatar.mount.updateMatrixWorld(true);

      const headY =
        (avatar.now.rig.P.head.y + avatar.now.w.body.d.head * 0.38) *
        avatar.now.scale;
      const headZ = avatar.now.rig.P.head.z * avatar.now.scale;
      const headCam = new THREE.PerspectiveCamera(20, 1, 0.05, 10);
      headCam.position.set(0.28, headY + 0.04, headZ + 1.15);
      headCam.lookAt(0, headY, headZ);

      const prevBg = scene.background;
      scene.background = new THREE.Color("#eef1ec");
      const size = 256;
      const snap = document.createElement("canvas");
      snap.width = size;
      snap.height = size;
      const ctx = snap.getContext("2d");

      const prevSize = new THREE.Vector2();
      renderer.getSize(prevSize);
      const prevPr = renderer.getPixelRatio();
      renderer.setPixelRatio(1);
      renderer.setSize(size, size, false);
      renderer.render(scene, headCam);
      ctx?.drawImage(renderer.domElement, 0, 0, size, size);

      renderer.setPixelRatio(prevPr);
      renderer.setSize(prevSize.x, prevSize.y, false);
      scene.background = prevBg;
      avatar.set(recipeToLook(recipe), prevMode);

      const dataUrl = snap.toDataURL("image/jpeg", 0.85);
      const base64 = dataUrl.split(",")[1] ?? "";
      let glbBase64: string | undefined;
      let glbFramesBase64: string[] | undefined;
      try {
        const frames = bakeRacerStrideFrames(recipe, { mode: "run", detail: "far" });
        const toBase64 = (bytes: Uint8Array) => {
          let binary = "";
          for (let i = 0; i < bytes.length; i += 8192) {
            binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, bytes.length)));
          }
          return btoa(binary);
        };
        glbFramesBase64 = frames.map(toBase64);
        glbBase64 = glbFramesBase64[1] ?? glbFramesBase64[0];
      } catch {
        /* Headshot + recipe still save even if GLB bake fails. */
      }
      onSave({ recipe, headshotJpegBase64: base64, glbBase64, glbFramesBase64 });
    } catch {
      setError("Could not capture your avatar photo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={wrapStyle}>
      <div
        ref={stageRef}
        style={stageStyle}
        onPointerDown={(e) => {
          dragRef.current = { active: true, x: e.clientX };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.x;
          dragRef.current.x = e.clientX;
          yawRef.current -= dx * 0.012;
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
        }}
      >
        {!ready && !error ? (
          <div style={placeholderStyle}>Preparing your 3D racer…</div>
        ) : null}
        {error ? <div style={placeholderStyle}>{error}</div> : null}
      </div>

      <div style={modeRowStyle}>
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
            style={chipStyle(mode === m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div style={panelStyle}>
        <div style={tabRowStyle} role="tablist">
          {(["body", "head", "clothes"] as TabId[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              style={tabStyle(tab === t)}
            >
              {t === "body" ? "Body" : t === "head" ? "Head" : "Clothes"}
            </button>
          ))}
        </div>

        <div style={scrollStyle}>
          {tab === "body" && (
            <>
              <Group label="Skin tone">
                <Swatches
                  list={AVATAR_SKIN_SWATCHES}
                  value={recipe.colors.skin}
                  onSelect={(hex) => setColor("skin", hex)}
                />
              </Group>
              <Group label="Build">
                <div style={gridStyle}>
                  {AVATAR_BUILDS.map((id) => (
                    <OptionCard
                      key={id}
                      label={LABELS[id] ?? id}
                      img={OPTION_IMAGE("build", id, assetsBaseUrl)}
                      selected={recipe.build === id}
                      onClick={() => setRecipe((p) => ({ ...p, build: id }))}
                    />
                  ))}
                </div>
              </Group>
            </>
          )}

          {tab === "head" && (
            <>
              <Group label="Hair">
                <div style={gridStyle}>
                  {AVATAR_HAIRS.map((id) => (
                    <OptionCard
                      key={id}
                      label={LABELS[id] ?? id}
                      img={OPTION_IMAGE("hair", id, assetsBaseUrl)}
                      selected={recipe.hair === id}
                      onClick={() => setRecipe((p) => ({ ...p, hair: id }))}
                    />
                  ))}
                </div>
              </Group>
              <Group label="Hair colour">
                <Swatches
                  list={AVATAR_HAIR_SWATCHES}
                  value={recipe.colors.hair}
                  onSelect={(hex) => setColor("hair", hex)}
                />
              </Group>
              <Group label="Extras">
                <div style={gridStyle}>
                  <OptionCard
                    label="Cap"
                    img={OPTION_IMAGE("extra", "cap", assetsBaseUrl)}
                    selected={recipe.cap}
                    onClick={() => setRecipe((p) => ({ ...p, cap: !p.cap }))}
                  />
                  <OptionCard
                    label="Glasses"
                    img={OPTION_IMAGE("extra", "glasses", assetsBaseUrl)}
                    selected={recipe.glasses}
                    onClick={() =>
                      setRecipe((p) => ({ ...p, glasses: !p.glasses }))
                    }
                  />
                </div>
              </Group>
            </>
          )}

          {tab === "clothes" && (
            <>
              <Group label="Top">
                <div style={gridStyle}>
                  {AVATAR_TOPS.map((id) => (
                    <OptionCard
                      key={id}
                      label={LABELS[id] ?? id}
                      img={OPTION_IMAGE("top", id, assetsBaseUrl)}
                      selected={recipe.top === id}
                      onClick={() => setRecipe((p) => ({ ...p, top: id }))}
                    />
                  ))}
                </div>
              </Group>
              <Group label="Top colour">
                <Swatches
                  list={AVATAR_CLOTH_SWATCHES}
                  value={recipe.colors.kit}
                  onSelect={(hex) => setColor("kit", hex)}
                />
              </Group>
              <Group label="Bottoms">
                <div style={gridStyle}>
                  {AVATAR_BOTTOMS.map((id) => (
                    <OptionCard
                      key={id}
                      label={LABELS[id] ?? id}
                      img={OPTION_IMAGE("bottom", id, assetsBaseUrl)}
                      selected={recipe.bottom === id}
                      onClick={() => setRecipe((p) => ({ ...p, bottom: id }))}
                    />
                  ))}
                </div>
              </Group>
              <Group label="Bottoms colour">
                <Swatches
                  list={AVATAR_CLOTH_SWATCHES}
                  value={recipe.colors.kit2}
                  onSelect={(hex) => setColor("kit2", hex)}
                />
              </Group>
              <Group label="Shoe colour">
                <Swatches
                  list={AVATAR_CLOTH_SWATCHES}
                  value={recipe.colors.shoe}
                  onSelect={(hex) => setColor("shoe", hex)}
                />
              </Group>
            </>
          )}
        </div>

        <div style={footerStyle}>
          {onCancel ? (
            <button type="button" onClick={onCancel} style={secondaryBtnStyle}>
              Cancel
            </button>
          ) : null}
          <button
            type="button"
            disabled={!ready || saving}
            onClick={captureHeadshotAndSave}
            style={primaryBtnStyle}
          >
            {saving ? "Saving…" : "Save racer"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#4e5854", letterSpacing: 0.3, textTransform: "uppercase" }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function Swatches({
  list,
  value,
  onSelect,
}: {
  list: readonly (readonly [string, string])[];
  value: string;
  onSelect: (hex: string) => void;
}) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
      {list.map(([name, hex]) => {
        const selected = value.toLowerCase() === hex.toLowerCase();
        return (
          <button
            key={hex}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={selected}
            onClick={() => onSelect(hex)}
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              background: hex,
              border: selected ? "3px solid #161b18" : "1px solid #cfd6ce",
              padding: 0,
              cursor: "pointer",
            }}
          />
        );
      })}
    </div>
  );
}

function OptionCard({
  label,
  img,
  selected,
  onClick,
}: {
  label: string;
  img: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
        padding: 8,
        borderRadius: 14,
        background: selected ? "#edf4df" : "#f6f8f5",
        border: selected ? "2px solid #161b18" : "1px solid #dfe5dc",
        cursor: "pointer",
      }}
    >
      <img
        src={img}
        alt={label}
        width={56}
        height={56}
        style={{ objectFit: "contain", pointerEvents: "none" }}
      />
      <span style={{ fontSize: 12, fontWeight: 600, color: "#161b18" }}>{label}</span>
    </button>
  );
}

const wrapStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100dvh",
  background: "#eef1ec",
  color: "#161b18",
  fontFamily: "system-ui, -apple-system, sans-serif",
  overflow: "hidden",
};
const stageStyle: React.CSSProperties = {
  position: "relative",
  flex: "1 1 46%",
  minHeight: 220,
  cursor: "grab",
};
const placeholderStyle: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  color: "#4e5854",
  fontSize: 14,
  padding: 20,
  textAlign: "center",
};
const modeRowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "center",
  gap: 8,
  padding: "6px 12px 10px",
};
const chipStyle = (active: boolean): React.CSSProperties => ({
  borderRadius: 999,
  padding: "6px 14px",
  fontSize: 12,
  fontWeight: 700,
  border: active ? "1px solid #161b18" : "1px solid #d5dcd3",
  background: active ? "#161b18" : "#ffffff",
  color: active ? "#ffffff" : "#161b18",
  cursor: "pointer",
});
const panelStyle: React.CSSProperties = {
  flex: "1 1 54%",
  background: "#ffffff",
  borderTopLeftRadius: 24,
  borderTopRightRadius: 24,
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
  boxShadow: "0 -4px 20px rgba(22, 27, 24, 0.08)",
};
const tabRowStyle: React.CSSProperties = {
  display: "flex",
  borderBottom: "1px solid #e7ece5",
  padding: "0 12px",
};
const tabStyle = (active: boolean): React.CSSProperties => ({
  flex: 1,
  padding: "12px 8px",
  fontSize: 13,
  fontWeight: 700,
  background: "none",
  border: "none",
  borderBottom: active ? "2px solid #161b18" : "2px solid transparent",
  color: active ? "#161b18" : "#6c7671",
  cursor: "pointer",
});
const scrollStyle: React.CSSProperties = {
  flex: 1,
  overflowY: "auto",
  padding: 16,
  display: "flex",
  flexDirection: "column",
  gap: 16,
};
const gridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))",
  gap: 8,
};
const footerStyle: React.CSSProperties = {
  display: "flex",
  gap: 10,
  padding: "12px 16px 20px",
  borderTop: "1px solid #e7ece5",
};
const primaryBtnStyle: React.CSSProperties = {
  flex: 1,
  borderRadius: 999,
  padding: "13px 18px",
  fontSize: 14,
  fontWeight: 700,
  border: "none",
  background: "#161b18",
  color: "#d4f24a",
  cursor: "pointer",
};
const secondaryBtnStyle: React.CSSProperties = {
  borderRadius: 999,
  padding: "13px 18px",
  fontSize: 14,
  fontWeight: 600,
  border: "1px solid #d5dcd3",
  background: "#ffffff",
  color: "#161b18",
  cursor: "pointer",
};
