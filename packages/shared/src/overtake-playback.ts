export type OvertakePlayback = {
  metresPerSecond: number;
  slowdownWeight: number;
  zoomBoost: number;
};

/** Default overtake replay pacing shared by native Floating Core and web overtakes. */
export const OVERTAKE_PLAYBACK: OvertakePlayback = {
  metresPerSecond: 1000,
  slowdownWeight: 6,
  zoomBoost: 0.6 + Math.log2(1.3),
};