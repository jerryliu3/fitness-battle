import { useState } from "react";
import { AppearanceControl } from "../src/ui/appearance-control";
import { PrecisionCanvas, PrecisionSurface } from "../src/ui/precision-surface";
import { PersonalRangeGauge } from "../src/ui/personal-range-gauge";
import { DayInstrument } from "../src/ui/day-instrument";
import { DimensionalButton } from "../src/ui/dimensional-button";
import { useFocusStyles } from "../src/ui/focus";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { SHELL_TYPOGRAPHY, type TypographyRole } from "@fitness-battle/shared";
import { AppText, PageHeader, Section, SectionStack, StatusBadge, Surface, ListRow, TextAction } from "../src/ui/section";
import { ScreenHeader } from "../src/ui/screen-header";

export default function ComponentGallery() {
  const f = useFocusStyles();
  const [presses, setPresses] = useState(0);

  const router = useRouter();
  return <PrecisionCanvas><SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}><ScreenHeader title="Components" onBack={() => router.back()}/><ScrollView contentContainerStyle={f.content}><SectionStack>
    <Section title="Precision materials"><AppearanceControl/><PrecisionSurface><DimensionalButton label="Press to feel the depth" onPress={() => setPresses(n => n+1)}/><AppText role="support" accessibilityLiveRegion="polite">{presses} presses</AppText><DimensionalButton label="Unavailable action" disabled onPress={() => {}}/><DayInstrument intervals={[{ start: 7.7 / 24, end: 8.55 / 24 }]} reading="50m" context="Moving today"/><PersonalRangeGauge label="HRV" value="61" unit="ms" current={61} low={48} high={62}/><PersonalRangeGauge label="Resting HR" value="52" unit="bpm" current={52} low={51} high={57}/><PersonalRangeGauge label="Sleep" value="—" unit="minutes" current={null} low={400} high={470}/><PersonalRangeGauge label="HRV without prior history" value="61" unit="ms" current={61} low={null} high={null}/></PrecisionSurface></Section>
    <PageHeader title="Everyday Club" subtitle="Review with large accessibility text and both system appearances."/>
    <Section title="Typography">{(Object.keys(SHELL_TYPOGRAPHY) as TypographyRole[]).map(role => <AppText key={role} role={role}>{role} · Everyday progress</AppText>)}</Section>
    <Section title="A longer section title that needs room to wrap" subtitle="Supporting copy follows the same hierarchy." action={<TextAction label="View all" accessibilityLabel="View all typography roles" onPress={() => router.replace("/components" as never)}/> }><Surface><ListRow title="Morning run" subtitle="Manual activity · Oct 24" trailing={<StatusBadge tone="success">Earned</StatusBadge>}/></Surface></Section>
    <Section title="States"><StatusBadge>Up next</StatusBadge><StatusBadge tone="success">Earned with a longer status label</StatusBadge><AppText secondary>No activities yet.</AppText><AppText accessibilityLiveRegion="polite">Activities could not load. Try again.</AppText></Section>
  </SectionStack></ScrollView></SafeAreaView></PrecisionCanvas>;
}
