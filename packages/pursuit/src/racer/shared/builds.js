// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Two builds from one body. Only widths and depths change; joints stay put, so every build runs, rides and drives the same way.
const DIM = { thigh: 0.37, shin: 0.37, ankle: 0.072, hipHalf: 0.070, torso: 0.385, shoulderHalf: 0.124, drop: 0.038, upper: 0.232, fore: 0.212, neck: 0.040, head: 0.350, foot: 1.0, hand: 1.0, seat: 0.100 };
// core rows: height in torso lengths, half width, half depth, forward shift. Limb rows: joint (0 root, 1 middle, 2 end), radius, backward shift.
const CORE = [[-0.27, 0.078, 0.066, -0.006], [-0.10, 0.123, 0.095, -0.008], [0.06, 0.128, 0.099, -0.006], [0.34, 0.114, 0.090, 0], [0.62, 0.122, 0.095, 0.002], [0.80, 0.126, 0.091, 0], [0.93, 0.108, 0.076, -0.002], [1.03, 0.072, 0.056, 0], [1.11, 0.046, 0.044, 0.002], [1.40, 0.042, 0.042, 0.010]];
const ARM = [[0, 0.041, 0], [0.5, 0.0375, 0], [1, 0.0350, 0], [1.4, 0.0335, 0], [2, 0.0285, 0]], LEG = [[0, 0.064, 0], [0.45, 0.059, 0], [1, 0.0485, 0], [1.35, 0.0455, 0.004], [1.75, 0.0370, 0.002], [2, 0.0340, 0]];
const RIDE = { pelvis: 24, chest: 47, arm: 40 };

// Multipliers for each torso row: width, depth, extra forward shift.
const shape = (dim, wide, arm, leg) => ({ dim: { ...DIM, ...dim }, core: CORE.map(([u, w, d, z], i) => [u, w * wide[i][0], d * wide[i][1], z + (wide[i][2] ?? 0)]), arm: ARM.map(([t, r, z], i) => [t, r * (arm[i] ?? arm.at(-1)), z]), leg: LEG.map(([t, r, z], i) => [t, r * (leg[i] ?? leg.at(-1)), z]), ride: RIDE });
const all = v => Array(10).fill(v);
export const BODIES = {
  regular: shape({}, all([1, 1]), [1], [1]),
  broad: shape({ armOut: 0.14, shoulderHalf: 0.152, hipHalf: 0.074 }, [[1, 1], [1.04, 1.04], [1.05, 1.05], [1.18, 1.12], [1.27, 1.20, 0.005], [1.27, 1.21, 0.004], [1.25, 1.16], [1.20, 1.12], [1.18, 1.12], [1.12, 1.08]], [1.34, 1.34, 1.25, 1.28, 1.12], [1.09, 1.12, 1.09, 1.13, 1.06]),
};
