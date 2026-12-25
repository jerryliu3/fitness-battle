export function makeBody(dim: Record<string, number>): {
  d: Record<string, number>;
  bind: Record<string, number[]>;
  names: string[];
  leg: number;
  headCentre: number[];
};
