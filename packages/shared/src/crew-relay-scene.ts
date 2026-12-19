import type { FieldNode } from "./field-course";
import type { crewRelay } from "./compete/crew-relay";
type Relay = ReturnType<typeof crewRelay>;
const path = (
  d: string,
  fill: string,
  extra: FieldNode["attrs"] = {},
): FieldNode => ({ tag: "path", attrs: { d, fill, ...extra } });
export type CrewRelaySceneOptions = {
  collectiveGold?: boolean;
  dark?: boolean;
  highlightMemberId?: string | null;
};

export function crewRelayScene(
  model: Relay,
  width: number,
  prefix: string,
  compact = false,
  options?: CrewRelaySceneOptions,
) {
  const length = Math.max(180, width - 52),
    left = 16;
  const dark = Boolean(options?.dark);
  const collectiveGold = Boolean(options?.collectiveGold);
  const highlightMemberId = options?.highlightMemberId ?? null;
  const point = (fraction: number, back = false, bottom = false) => ({
    x: left + fraction * length + (back ? 24 : 0),
    y:
      174 -
      (compact ? 34 : 0) -
      fraction * 30 +
      (back ? -46 : 0) +
      (bottom ? 18 : 0),
  });
  const p = (fraction: number, back = false, bottom = false) => {
    const { x, y } = point(fraction, back, bottom);
    return `${x} ${y}`;
  };
  const top = (a: number, b: number) =>
    `M${p(a)} L${p(b)} L${p(b, true)} L${p(a, true)}Z`;
  const face = (a: number, b: number) =>
    `M${p(a)} L${p(b)} L${p(b, false, true)} L${p(a, false, true)}Z`;
  const ground: FieldNode[] = [
    path(top(0, 1), dark ? "#2a313c" : "#e4ece8"),
    path(face(0, 1), dark ? "#1f252e" : "#c7d5cf"),
    path(`M${p(1)} L${p(1, true)} L${p(1, true, true)} L${p(1, false, true)}Z`, dark ? "#161a21" : "#a8bdb4"),
    path(`M${p(0)} L${p(1)}`, "none", { stroke: dark ? "#38414f" : "#d3dfd9", strokeWidth: 2 }),
  ];
  const seamOverlap = 0.5 / length;
  const segments = model.segments
    .filter((s) => s.fraction > 0)
    .map((s, i) => {
      // Slightly overlap non-leading segments so consecutive polygons never expose an anti-aliased seam.
      const start = i > 0 ? Math.max(0, s.start - seamOverlap) : s.start;
      const end = s.start + s.fraction;
      const emphasized = !highlightMemberId || highlightMemberId === s.id;
      const fillTopStart = collectiveGold
        ? emphasized ? "#f5d366" : dark ? "#3d4a45" : "#9aa89a"
        : s.color;
      const fillTopEnd = collectiveGold
        ? emphasized ? "#e3b63c" : dark ? "#2d3632" : "#849384"
        : s.color;
      const fillFace = collectiveGold
        ? emphasized ? "#d4a62a" : dark ? "#252c28" : "#7d8c7a"
        : s.color;
      return {
        id: s.id,
        nodes: [
          {
            tag: "defs",
            attrs: {},
            children: [
              {
                tag: "linearGradient",
                attrs: {
                  id: `${prefix}-${i}`,
                  x1: "0",
                  y1: "0",
                  x2: "0",
                  y2: "1",
                },
                children: [
                  { tag: "stop", attrs: { offset: 0, stopColor: fillTopStart } },
                  {
                    tag: "stop",
                    attrs: { offset: 1, stopColor: fillTopEnd, stopOpacity: collectiveGold ? 0.92 : 0.7 },
                  },
                ],
              },
            ],
          },
          path(face(start, end), fillFace),
          path(top(start, end), `url(#${prefix}-${i})`),
        ] as FieldNode[],
      };
    });
  const finish: FieldNode[] = [];
  if (model.finish !== null) {
    const f = model.finish;
    // Print the checks in the top plane and wrap down the front face of the block.
    const strip = 10 / length;
    const a = Math.max(0, f - strip / 2);
    const b = Math.min(1, f + strip / 2);
    const surface = (fraction: number, depth: number) => {
      const front = point(fraction), back = point(fraction, true);
      return `${front.x + (back.x - front.x) * depth} ${front.y + (back.y - front.y) * depth}`;
    };
    const finishTile = (row: number, col: number, face = false) => {
      const topRow = face ? 7 - row : row;
      const light = (topRow + col) % 2 ? "#ffffff" : "#142b3b";
      return face ? (light === "#ffffff" ? "#142b3b" : "#ffffff") : light;
    };
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 2; col++) {
        const x0 = a + (b - a) * col / 2, x1 = a + (b - a) * (col + 1) / 2;
        const y0 = row / 8, y1 = (row + 1) / 8;
        finish.push(path(`M${surface(x0, y0)} L${surface(x1, y0)} L${surface(x1, y1)} L${surface(x0, y1)}Z`, finishTile(row, col)));
      }
    }
    const faceSurface = (fraction: number, depth: number) => {
      const topPt = point(fraction, false, false), bottomPt = point(fraction, false, true);
      return `${topPt.x + (bottomPt.x - topPt.x) * depth} ${topPt.y + (bottomPt.y - topPt.y) * depth}`;
    };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 2; col++) {
        const x0 = a + (b - a) * col / 2, x1 = a + (b - a) * (col + 1) / 2;
        const y0 = row / 4, y1 = (row + 1) / 4;
        finish.push(path(`M${faceSurface(x0, y0)} L${faceSurface(x1, y0)} L${faceSurface(x1, y1)} L${faceSurface(x0, y1)}Z`, finishTile(row, col, true)));
      }
    }
  }
  const people = model.segments.map((s, i) => {
    const x = left + ((i + 0.5) * length) / Math.max(1, model.segments.length),
      fraction = s.start + s.fraction / 2;
    return {
      id: s.id,
      x,
      y: compact ? 4 : 20,
      anchorX: left + fraction * length + 12,
      anchorY: 151 - (compact ? 34 : 0) - fraction * 30,
      color: s.color,
    };
  });
  for (const person of people)
    ground.push(
      path(
        `M${person.x} ${compact ? 38 : 94} Q${person.x} ${compact ? 82 : 116} ${person.anchorX} ${person.anchorY}`,
        "none",
        {
          stroke: collectiveGold ? (dark ? "#64748b" : "#94a3b8") : person.color,
          strokeWidth: 1.5,
          strokeDasharray: "3 4",
        },
      ),
    );
  return {
    ground,
    segments,
    finish,
    people,
    finishX: model.finish === null ? null : left + model.finish * length,
    height: compact ? 176 : 250,
  };
}
