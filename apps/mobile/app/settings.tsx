import { useFocusStyles } from "../src/ui/focus";
import { AppText, SectionStack } from "../src/ui/section";
import { ScreenHeader } from "../src/ui/screen-header";

import { router } from "expo-router";
import { ScrollView, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../src/lib/auth";
import { useExperiments } from "../src/lib/use-experiments";
import { SettingsRow } from "../src/ui/settings-row";

export default function SettingsScreen() {
  const f = useFocusStyles();
  const { user } = useAuth();
  const { enrolled, saving, setExperimentsEnrolled } = useExperiments();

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
            {user ? (
              <View
                style={[
                  f.section,
                  f.row,
                  { paddingVertical: 14, minHeight: 72 },
                ]}
              >
                <View style={f.grow}>
                  <AppText role="row">Enroll in experiments</AppText>
                  <AppText role="support" secondary>
                    Opt into early features on this account
                  </AppText>
                </View>
                <Switch
                  accessibilityLabel="Enroll in experiments"
                  value={enrolled}
                  disabled={saving}
                  onValueChange={(next) => {
                    void setExperimentsEnrolled(next);
                  }}
                />
              </View>
            ) : null}
          </View>
        </SectionStack>
      </ScrollView>
    </SafeAreaView>
  );
}
