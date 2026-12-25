import { PortraitPicker } from "./portrait-picker";
import { RacerStudioSheet } from "./racer-studio-sheet";
import { useThemeColors } from "../theme";
import { playCue } from "../lib/haptics";
import { AppText } from "../ui/section";
import {
  buildAvatarCleanupPathsForProfileChange,
  APP_ICON_PATHS,
  parseAvatarRecipe,
  portraitForAvatarEditor,
  type AvatarRecipe,
  type CompeteState,
  type Portrait,
} from "@fitness-battle/shared";
import * as ImagePicker from "expo-image-picker";

async function photoLibraryDenied() {
  try {
    const permission = await ImagePicker.getMediaLibraryPermissionsAsync();
    return permission.status === "denied";
  } catch {
    return false;
  }
}
import { useEffect, useRef, useState } from "react";
import { Image, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { decodePhoto } from "../lib/profile-photo";
import { uploadNativeProfileAvatar } from "../lib/avatar-upload";
import { cacheCustomRacerGlb } from "../lib/racer-glb-cache";
import { supabase } from "../lib/supabase";
import { AppIcon } from "../ui/app-icon";

import { AnchoredMenu, AnchoredMenuItem, useAnchoredMenu } from "../ui/anchored-menu";

export function ProfilePhoto({ state, editSize = 144 }: { state: CompeteState; editSize?: number }) {
const c=useThemeColors();

  const { user, offlineMode } = useAuth();
  const { dispatch } = useCompeteStore();
  const [portraitOwner, setPortraitOwner] = useState<string | null>(null);
  const [racerOwner, setRacerOwner] = useState<string | null>(null);
  const [racerRecipe, setRacerRecipe] = useState<AvatarRecipe | null>(null);
  const [busy, setBusy] = useState(false);
  const flight = useRef(false);
  const pendingPicker = useRef<{ owner: string; kind: "photo" | "avatar" | "racer" } | null>(null);
  const ownerRef = useRef(user?.id);
  ownerRef.current = user?.id;
  const [error, setError] = useState("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!user || offlineMode) return;
    let cancelled = false;
    supabase
      .from("profiles")
      .select("avatar_recipe")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) {
          const parsed = parseAvatarRecipe(data?.avatar_recipe);
          if (parsed) setRacerRecipe(parsed);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, offlineMode]);
  async function change(remove = false, portraitJpeg?: string, portraitChoice?: Portrait | null) {
    if (!user || flight.current) return;
    flight.current = true;
    setBusy(true);
    setError("");
    const id = user.id;
    try {
      let url: string | null = null;
      let base64 = portraitJpeg;
      if (!remove && !base64) {
        if (await photoLibraryDenied()) {
          setError(
            "Photo library access is off. Overtaek still works without a profile photo.",
          );
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.65,
          base64: true,
        });
        if (result.canceled) {
          if (await photoLibraryDenied()) {
            setError(
              "Photo library access is off. Overtaek still works without a profile photo.",
            );
          }
          return;
        }
        const asset = result.assets[0];
        if (!asset.base64)
          throw new Error(
            "Could not read that photo. Please choose another image.",
          );
        base64 = asset.base64;
      }
      if (base64) {
        const bytes = decodePhoto(base64);
        if (bytes.byteLength > 5 * 1024 * 1024)
          throw new Error("Choose a photo smaller than 5 MB.");
        if (!mounted.current || ownerRef.current !== id) return;
        if (offlineMode) {
          url = `data:image/jpeg;base64,${base64}`;
        } else {
          url = await uploadNativeProfileAvatar(bytes, id);
        }
      }
      if (remove && !offlineMode) {
        const { error: removeError } = await supabase.storage.from("avatars").remove(
          buildAvatarCleanupPathsForProfileChange({
            userId: id,
            previousAvatarUrl: state.avatarUrl,
            nextAvatarUrl: null,
          }),
        );
        if (removeError) throw removeError;
      }
      if (mounted.current && ownerRef.current === id) {
        const avatarPortrait =
          remove ? null
          : portraitChoice !== undefined ? portraitChoice
          : base64 ? null
          : undefined;
        dispatch({
          type: "set-avatar",
          avatarUrl: url,
          ...(avatarPortrait !== undefined ? { avatarPortrait } : {}),
          accountId: id,
        });
      }
    } catch (e) {
      if (mounted.current && ownerRef.current === id) {
        void playCue("error");
        setError(
          e instanceof Error ? e.message : "Could not update your photo.",
        );
      }
    } finally {
      flight.current = false;
      setBusy(false);
    }
  }
  const photoMenu = useAnchoredMenu({ minWidth: 196, estimatedHeight: 164 });
  return (
    <View style={{ alignItems: "center", gap: 8, alignSelf: "center" }}>
      <View ref={photoMenu.anchorRef} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit profile photo"
          accessibilityState={{ expanded: photoMenu.open }}
          disabled={!user || busy}
          onPress={() => {
            if (!user || busy) return;
            photoMenu.toggle();
          }}
          style={{
            width: editSize,
            height: editSize,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: editSize,
              height: editSize,
              borderRadius: editSize / 2,
              overflow: "hidden",
              backgroundColor: c.soft,
              borderWidth: 1,
              borderColor: c.line,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {state.avatarUrl ? (
              <Image
                source={{ uri: state.avatarUrl }}
                style={{ width: "100%", height: "100%" }}
                accessibilityIgnoresInvertColors
              />
            ) : (
              <Svg width={editSize * 0.35} height={editSize * 0.35} viewBox="0 0 24 24">
                <Path d={APP_ICON_PATHS.person} fill={c.muted} />
              </Svg>
            )}
          </View>
          <View
            style={{
              position: "absolute",
              right: 4,
              bottom: 4,
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: c.card,
              borderWidth: 1,
              borderColor: c.line,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AppIcon name="edit" size={16} />
          </View>
        </Pressable>
      </View>
      <AnchoredMenu
        open={photoMenu.open}
        menuLayout={photoMenu.menuLayout}
        accessibilityLabel="Close profile photo menu"
        onDismiss={() => {
          const pending = pendingPicker.current;
          pendingPicker.current = null;
          if (!pending || !mounted.current || ownerRef.current !== pending.owner) return;
          if (pending.kind === "avatar") setPortraitOwner(pending.owner);
          else if (pending.kind === "racer") setRacerOwner(pending.owner);
          else void change();
        }}
        onClose={() => {
          if (!busy) photoMenu.close();
        }}
      >
        <AnchoredMenuItem
          label={busy ? "Updating…" : "Choose photo"}
          disabled={busy}

          onPress={() => {
            if (!user || flight.current || pendingPicker.current) return;
            // UIKit must finish dismissing our menu before presenting the picker.
            pendingPicker.current = { owner: user.id, kind: "photo" };
            photoMenu.close();
          }}
        />
        <AnchoredMenuItem label="Choose avatar" disabled={busy} onPress={() => {
          if (!user || flight.current || pendingPicker.current) return;
          pendingPicker.current = { owner: user.id, kind: "avatar" };
          photoMenu.close();
        }} />
        <AnchoredMenuItem label="Customize 3D racer" disabled={busy} onPress={() => {
          if (!user || flight.current || pendingPicker.current) return;
          pendingPicker.current = { owner: user.id, kind: "racer" };
          photoMenu.close();
        }} />
        {state.avatarUrl ? (
          <AnchoredMenuItem
            label="Delete photo"
            destructive
            disabled={busy}
            onPress={() => {
              photoMenu.close();
              void change(true);
            }}
          />
        ) : null}
      </AnchoredMenu>
      {portraitOwner === user?.id && <PortraitPicker sport={state.primary}
        value={portraitForAvatarEditor(state)}
        onClose={() => setPortraitOwner(null)}
        onChoose={(bytes, portrait) => {
          if (user && ownerRef.current === user.id) void change(false, bytes, portrait);
        }} />}
      <RacerStudioSheet
        visible={racerOwner === user?.id}
        initialRecipe={racerRecipe}
        onClose={() => setRacerOwner(null)}
        onSave={({ recipe, headshotJpegBase64, glbBase64, glbFramesBase64 }) => {
          if (!user || ownerRef.current !== user.id) return;
          setRacerRecipe(recipe);
          const glbPayload = glbFramesBase64?.length ? glbFramesBase64 : glbBase64;
          if (glbPayload) {
            void cacheCustomRacerGlb(user.id, glbPayload);
          }
          if (!offlineMode) {
            void supabase.rpc("set_avatar_recipe", { p_recipe: recipe });
          }
          void change(false, headshotJpegBase64, null);
        }}
      />
      {error ? (
        <AppText role="caption" secondary  accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}