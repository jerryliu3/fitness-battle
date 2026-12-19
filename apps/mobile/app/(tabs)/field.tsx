import { AmbientGoldWash } from "../../src/ui/ambient-gold-wash";
import { useFocusStyles } from "../../src/ui/focus";
import { SectionStack } from "../../src/ui/section";
import { useState } from "react";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CrewHub } from "../../src/features/crew";
export default function CrewScreen() {
const f=useFocusStyles();
  const [venueScrollLock, setVenueScrollLock] = useState(false);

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
