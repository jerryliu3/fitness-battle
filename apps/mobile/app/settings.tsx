import { useFocusStyles } from "../src/ui/focus";
import { AppText, SectionStack } from "../src/ui/section";
import { ScreenHeader } from "../src/ui/screen-header";

import { useEffect, useState } from "react";
import { router } from "expo-router";
import { Modal, Pressable, ScrollView, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import WebView from "react-native-webview";

import { useAuth } from "../src/lib/auth";
import { mobileEnv } from "../src/lib/env";
import { supabase } from "../src/lib/supabase";
import { SettingsRow } from "../src/ui/settings-row";

export default function SettingsScreen() {
  const f = useFocusStyles();
  const { user, offlineMode } = useAuth();
  const [enrolled, setEnrolled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mapPreviewOpen, setMapPreviewOpen] = useState(false);

  useEffect(() => {
    if (!user || offlineMode) return;
    let cancelled = false;
    supabase
      .from("athlete_prefs")
      .select("experiments_enrolled")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && typeof data?.experiments_enrolled === "boolean") {
          setEnrolled(data.experiments_enrolled);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, offlineMode]);

  async function toggleExperiments(next: boolean) {
    if (!user || saving) return;
    const prev = enrolled;
    setEnrolled(next);
    if (offlineMode) return;
    setSaving(true);
    const { error } = await supabase.rpc("set_experiments_enrolled", {
      p_enabled: next,
    });
    if (error) setEnrolled(prev);
    setSaving(false);
  }

  const mapPreviewUri = `${mobileEnv.apiUrl.replace(/\/$/, "")}/arena-scene?scene=map&enrolled=true`;
  const mapPreviewOrigin = new URL(mapPreviewUri).origin;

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
                    void toggleExperiments(next);
                  }}
                />
              </View>
            ) : null}
            {enrolled ? (
              <SettingsRow
                title="3D city map view"
                detail="Preview 3D racers on Mapbox"
                onPress={() => setMapPreviewOpen(true)}
              />
            ) : null}
          </View>
        </SectionStack>
      </ScrollView>
      <Modal
        visible={mapPreviewOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setMapPreviewOpen(false)}
      >
        <SafeAreaView style={f.safe} edges={["top"]}>
          <View style={[f.row, { paddingHorizontal: 16, paddingVertical: 10 }]}>
            <AppText role="row" style={f.grow}>
              3D city map
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMapPreviewOpen(false)}
              style={{ padding: 6 }}
            >
              <AppText role="row">Done</AppText>
            </Pressable>
          </View>
          <WebView
            source={{ uri: mapPreviewUri }}
            originWhitelist={[mapPreviewOrigin]}
            javaScriptEnabled
            style={{ flex: 1 }}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
