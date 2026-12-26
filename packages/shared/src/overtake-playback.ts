/** Default overtake replay pacing shared by native Floating Core and web overtakes. */
export const OVERTAKE_PLAYBACK = {
  metresPerSecond: 1000,
  slowdownWeight: 6,
  zoomBoost: 0.6 + Math.log2(1.3),
} as const;

export type OvertakePlayback = typeof OVERTAKE_PLAYBACK;