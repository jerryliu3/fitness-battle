import type { FieldNode } from "./field-course";

export interface ClubhousePalette {
  skyTop: string;
  skyMid: string;
  skyLow: string;
  sunCore: string;
  sunGlow: string;
  ridgeFar: string;
  ridgeNear: string;
  foliageBack: string;
  foliageFront: string;
  roofTop: string;
  roofTrim: string;
  wallMain: string;
  wallShade: string;
  windowGlow: string;
  windowMullion: string;
  terrace: string;
  terraceEdge: string;
  trackBase: string;
  trackLane: string;
  pillBg: string;
  pillBorder: string;
  pillInk: string;
}

export function clubhousePalette(dark: boolean): ClubhousePalette {
  return dark
    ? {
        skyTop: "#131b26",
        skyMid: "#1b2838",
        skyLow: "#263749",
        sunCore: "#f5cf64",
        sunGlow: "#e2b23b",
        ridgeFar: "#1a2533",
        ridgeNear: "#151f2b",
        foliageBack: "#1a2e28",
        foliageFront: "#12231e",
        roofTop: "#0e151f",
        roofTrim: "#394657",
        wallMain: "#27313d",
        wallShade: "#1c232d",
        windowGlow: "#f5cb5c",
        windowMullion: "#18202a",
        terrace: "#2c3440",
        terraceEdge: "#181d25",
        trackBase: "#202731",
        trackLane: "#505c6d",
        pillBg: "rgba(15, 23, 42, 0.72)",
        pillBorder: "rgba(255, 255, 255, 0.16)",
        pillInk: "#f8fafc",
      }
    : {
        skyTop: "#cfdce4",
        skyMid: "#dfe7e6",
        skyLow: "#efe9d8",
        sunCore: "#f9df86",
        sunGlow: "#f1c75b",
        ridgeFar: "#b8c7c4",
        ridgeNear: "#9eb3ae",
        foliageBack: "#5a7265",
        foliageFront: "#42594d",
        roofTop: "#1a2430",
        roofTrim: "#d2b483",
        wallMain: "#c99f6e",
        wallShade: "#9e784f",
        windowGlow: "#fae194",
        windowMullion: "#2c3642",
        terrace: "#e2ddd2",
        terraceEdge: "#c7c0b2",
        trackBase: "#cbd2ce",
        trackLane: "#ffffff",
        pillBg: "rgba(20, 29, 39, 0.62)",
        pillBorder: "rgba(255, 255, 255, 0.28)",
        pillInk: "#ffffff",
      };
}

export const CLUBHOUSE_ART_VIEWBOX = "0 0 360 176";

const fn = (tag: FieldNode["tag"], attrs: FieldNode["attrs"], children?: FieldNode[]): FieldNode => ({ tag, attrs, children });

export function clubhouseSceneNodes(dark: boolean, gradId: string): FieldNode[] {
  const p = clubhousePalette(dark);
  return [
    fn("defs", {}, [
      fn("radialGradient", { id: gradId, cx: "50%", cy: "42%", r: "48%" }, [
        fn("stop", { offset: "0%", stopColor: p.sunCore, stopOpacity: dark ? 0.45 : 0.72 }),
        fn("stop", { offset: "55%", stopColor: p.sunGlow, stopOpacity: dark ? 0.16 : 0.28 }),
        fn("stop", { offset: "100%", stopColor: p.sunGlow, stopOpacity: 0 }),
      ]),
    ]),
    fn("rect", { x: 0, y: 0, width: 360, height: 60, fill: p.skyTop }),
    fn("rect", { x: 0, y: 56, width: 360, height: 44, fill: p.skyMid }),
    fn("rect", { x: 0, y: 96, width: 360, height: 40, fill: p.skyLow }),
    fn("circle", { cx: 180, cy: 72, r: 108, fill: `url(#${gradId})` }),
    fn("circle", { cx: 180, cy: 62, r: 18, fill: p.sunCore, fillOpacity: dark ? 0.8 : 0.92 }),
    fn("path", { d: "M0 116 Q56 98 118 110 T246 106 T360 112 L360 132 L0 132 Z", fill: p.ridgeFar }),
    fn("path", { d: "M0 124 Q74 114 156 121 T360 118 L360 136 L0 136 Z", fill: p.ridgeNear }),
    fn("g", {}, [
      fn("path", { d: "M18 128 L31 82 L44 128 Z", fill: p.foliageBack }),
      fn("path", { d: "M40 128 L55 72 L70 128 Z", fill: p.foliageFront }),
      fn("circle", { cx: 72, cy: 112, r: 16, fill: p.foliageBack }),
      fn("path", { d: "M294 128 L309 78 L324 128 Z", fill: p.foliageFront }),
      fn("path", { d: "M322 128 L335 90 L348 128 Z", fill: p.foliageBack }),
      fn("circle", { cx: 284, cy: 114, r: 15, fill: p.foliageBack }),
    ]),
    fn("rect", { x: 92, y: 76, width: 176, height: 50, rx: 2, fill: p.wallMain }),
    fn("rect", { x: 144, y: 84, width: 72, height: 42, fill: p.wallShade }),
    fn("rect", { x: 102, y: 86, width: 34, height: 28, rx: 2, fill: p.windowGlow, fillOpacity: 0.92 }),
    fn("rect", { x: 148, y: 88, width: 64, height: 38, rx: 2, fill: p.windowGlow, fillOpacity: 0.86 }),
    fn("rect", { x: 224, y: 86, width: 34, height: 28, rx: 2, fill: p.windowGlow, fillOpacity: 0.92 }),
    fn("rect", { x: 118, y: 86, width: 2, height: 28, fill: p.windowMullion }),
    fn("rect", { x: 179, y: 88, width: 2, height: 38, fill: p.windowMullion }),
    fn("rect", { x: 240, y: 86, width: 2, height: 28, fill: p.windowMullion }),
    fn("path", { d: "M74 78 L180 48 L286 78 L278 83 L82 83 Z", fill: p.roofTop }),
    fn("rect", { x: 80, y: 79, width: 200, height: 4, fill: p.roofTrim }),
    fn("rect", { x: 92, y: 78, width: 6, height: 48, fill: p.roofTop }),
    fn("rect", { x: 142, y: 78, width: 5, height: 48, fill: p.roofTop }),
    fn("rect", { x: 213, y: 78, width: 5, height: 48, fill: p.roofTop }),
    fn("rect", { x: 262, y: 78, width: 6, height: 48, fill: p.roofTop }),
    fn("rect", { x: 0, y: 126, width: 360, height: 50, fill: p.trackBase }),
    fn("path", { d: "M72 126 L288 126 L306 135 L54 135 Z", fill: p.terrace }),
    fn("rect", { x: 54, y: 134, width: 252, height: 3, fill: p.terraceEdge }),
    fn("path", { d: "M0 154 L360 154", stroke: p.trackLane, strokeOpacity: 0.35, strokeWidth: 1.5 }),
    fn("path", { d: "M0 165 L360 165", stroke: p.trackLane, strokeOpacity: 0.25, strokeWidth: 1.5, strokeDasharray: "10 8" }),
  ];
}
