export {
  BOOT_DURATION_MS,
  READY_END,
  FLIGHT_END,
  ZOOM_END,
  bootDashProgress,
  bootFlightT,
  bootFlyProgress,
  bootFrame,
  bootKCrossfade,
  bootKMorph,
  clamp,
  smooth,
  type BootFrame,
  type BootLayout,
} from "./motion";
export { bootEmberPose } from "./pose";
export type { CompeteLoadStatus } from "./load-status";
export { isCompeteDataReady, shouldShowBootSplash } from "./gate";

export { DEFAULT_BOOT_SPLASH_VARIANT, LOGO_RACE_DURATION_MS, logoRaceWords, stackedLayout, staggeredLogoFrame, type BootSplashVariant, type LogoRaceWord } from "./logo-race";
export {
  advanceSplitReveal,
  splitRevealSvg,
  SPLIT_REVEAL_ARROW,
  SPLIT_REVEAL_CUT_RING,
  SPLIT_REVEAL_END,
  SPLIT_REVEAL_EXIT,
  SPLIT_REVEAL_GOLD,
  SPLIT_REVEAL_HOLD,
  SPLIT_REVEAL_LAUNCH_BREATHE_AFTER_MS,
  SPLIT_REVEAL_LAUNCH_FADE_MS,
  SPLIT_REVEAL_LAUNCH_LOCKUP_MS,
  SPLIT_REVEAL_LAUNCH_STRIKE_AT,
  SPLIT_REVEAL_LAUNCH_STRIKE_MS,
  SPLIT_REVEAL_LAUNCH_TOTAL_MS,
} from "./split-reveal";
