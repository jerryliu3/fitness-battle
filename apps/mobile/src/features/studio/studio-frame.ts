import type { StudioVisualState } from "./studio-state";

export type FloorColor = [number, number, number];
export type StudioFrame = {
  anchors: [number, number][];
  floor: FloorColor;
  night: boolean;
  mode: "live" | "compatibility" | "loading";
};
export type StudioSceneProps = {
  visual: StudioVisualState;
  onFrame: (frame: StudioFrame) => void;
};

export function isStudioFrame(value: unknown): value is StudioFrame {
  if (!value || typeof value !== "object") return false;
  const { anchors, floor, night, mode } = value as Partial<StudioFrame>;
  return Array.isArray(anchors) && anchors.length === 5
    && anchors.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))
    && Array.isArray(floor) && floor.length === 3 && floor.every(Number.isFinite)
    && typeof night === "boolean" && (mode === "live" || mode === "compatibility" || mode === "loading");
}
