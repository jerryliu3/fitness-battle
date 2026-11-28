import { useFocusStyles } from "../src/ui/focus";
import { SectionStack } from "../src/ui/section";
import { ScreenHeader } from "../src/ui/screen-header";

import { router } from "expo-router";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SettingsRow } from "../src/ui/settings-row";

export default function SettingsScreen() {
const f=useFocusStyles();

  return (
    <SafeAreaView style={f.safe} edges={["top"]}>
      <ScreenHeader
        title="Settings"
        onBack={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace("/athlete");
          }
        }}
      />
      <ScrollView contentContainerStyle={f.content}>
        <SectionStack divided={false}>
          <View style={{ gap: 8 }}>
          <SettingsRow
            title="Edit profile"
            detail="Name, city & card"
            onPress={() =>
              router.push({
                pathname: "/athlete-settings",
                params: { panel: "profile" },
              })
            }
          />
          <SettingsRow
            title="Data Sync"
            detail="Trackers, device health & history"
            onPress={() =>
              router.push({
                pathname: "/athlete-settings",
                params: { panel: "connections" },
              })
            }
          />
          <SettingsRow
            title="Preferences"
            detail="Units & sports"
            onPress={() =>
              router.push({
                pathname: "/athlete-settings",
                params: { panel: "preferences" },
              })
            }
          />
          <SettingsRow
            title="Notifications"
            detail="Your updates, your choice"
            onPress={() => router.push("/notifications")}
          />
          <SettingsRow
            title="How scoring works"
            detail="Levels & eligibility"
            onPress={() =>
              router.push({
                pathname: "/athlete-settings",
                params: { panel: "scoring" },
              })
            }
          />
          <SettingsRow
            title="Account"
            detail="Reset password, sign out & delete account"
            onPress={() =>
              router.push({
                pathname: "/athlete-settings",
                params: { panel: "account" },
              })
            }
          />
          </View>
        </SectionStack>
      </ScrollView>
    </SafeAreaView>
  );
}
