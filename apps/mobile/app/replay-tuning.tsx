import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { OVERTAKE_PLAYBACK } from "../src/features/floating-core-moment";
import { OnboardingOvertake } from "../src/features/onboarding-overtake";
import { prefetchOnboardingCourseFromApi } from "../src/lib/onboarding-course";
import { useThemeColors } from "../src/theme";
import { FocusSegments } from "../src/ui/focus";
import { ScreenHeader } from "../src/ui/screen-header";

/** Unlinked presentation study: uses the real scene without any account writes. */
export default function ReplayTuning() {
  const c = useThemeColors(), router = useRouter();
  const [metresPerSecond, setSpeed] = useState<number>(OVERTAKE_PLAYBACK.metresPerSecond);
  const [slowdownWeight, setSlowdown] = useState<number>(OVERTAKE_PLAYBACK.slowdownWeight);
  const [zoomBoost, setZoom] = useState<number>(OVERTAKE_PLAYBACK.zoomBoost);
  const [courseRevision, setCourseRevision] = useState(0);
  useEffect(() => { let active = true; void prefetchOnboardingCourseFromApi().then(course => { if (active && course) setCourseRevision(value => value + 1); }); return () => { active = false; }; }, []);
  const tuning = useMemo(() => ({ metresPerSecond, slowdownWeight, zoomBoost }), [metresPerSecond, slowdownWeight, zoomBoost]);
  const close = () => router.canGoBack() ? router.back() : router.replace("/welcome");
  return <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: c.paper }}>
    <ScreenHeader title="Overtake tuning" onBack={close} nativeBar={false} />
    <View style={{ flex: 1 }}>
      <OnboardingOvertake key={`${courseRevision}:${metresPerSecond}:${slowdownWeight}:${zoomBoost}`} sport="cycling" name="You" playback={tuning} onComplete={close} onBack={close} />
    </View>
    <View style={{ padding: 12, gap: 8 }}>
      <FocusSegments label="Travel speed" value={String(metresPerSecond)} onChange={value => setSpeed(Number(value))}
        options={[{ value: "600", label: "Slow" }, { value: "1000", label: "Default" }, { value: "1500", label: "Fast" }]} />
      <FocusSegments label="Pass slowdown" value={String(slowdownWeight)} onChange={value => setSlowdown(Number(value))}
        options={[{ value: "3", label: "Light" }, { value: "6", label: "Balanced" }, { value: "18", label: "Original" }]} />
      <FocusSegments label="Camera closeness" value={String(zoomBoost)} onChange={value => setZoom(Number(value))}
        options={[{ value: "0", label: "Wide" }, { value: "0.6", label: "Close" }, { value: String(OVERTAKE_PLAYBACK.zoomBoost), label: "Default" }]} />
    </View>
  </SafeAreaView>;
}
