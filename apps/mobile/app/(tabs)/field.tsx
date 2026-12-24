import { AmbientGoldWash } from "../../src/ui/ambient-gold-wash";
import { useFocusStyles } from "../../src/ui/focus";
import { SectionStack } from "../../src/ui/section";
import { useState } from "react";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CrewHub } from "../../src/features/crew";
import { useBootOpened } from "../../src/ui/boot-readiness";
import { View } from "react-native";
export default function CrewScreen() {
const f=useFocusStyles();
  const bootOpened = useBootOpened();
  const [venueScrollLock, setVenueScrollLock] = useState(false);

  if (!bootOpened) {
    return (
      <SafeAreaView style={f.safe} edges={["top"]}>
        <View style={{ flex: 1 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={f.safe} edges={["top"]}>
      <AmbientGoldWash />
      <ScrollView scrollEnabled={!venueScrollLock} contentContainerStyle={f.content}>
<SectionStack divided={false}>
        <CrewHub onParentScrollLock={setVenueScrollLock} />
      </SectionStack>
</ScrollView>
    </SafeAreaView>
  );
}
