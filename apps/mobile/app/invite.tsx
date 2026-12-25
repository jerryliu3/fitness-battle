import AsyncStorage from "@react-native-async-storage/async-storage";
import { GUEST_SIGNUP_PENDING_KEY, hasCompletedOnboardingIntro } from "@fitness-battle/shared";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useAuth } from "../src/lib/auth";
import { stashPendingCrewInvite } from "../src/lib/guest-entry";
import { readGuestIntroDraft } from "../src/lib/guest-intro";
import { useOnboardingRequired } from "../src/session/use-account-phase";

export default function CrewInvite() {
  const { invite } = useLocalSearchParams<{ invite?: string | string[] }>();
  const code = (Array.isArray(invite) ? invite[0] : invite)?.trim().toUpperCase() ?? "";
  const { user } = useAuth();
  const { pending, required } = useOnboardingRequired();
  const [setupPath, setSetupPath] = useState<"/welcome" | "/onboarding" | null>(null);

  useEffect(() => {
    if (code) void stashPendingCrewInvite(code);
  }, [code]);

  useEffect(() => {
    if (!required || pending) {
      setSetupPath(null);
      return;
    }
    let alive = true;
    void Promise.all([
      readGuestIntroDraft(),
      AsyncStorage.getItem(GUEST_SIGNUP_PENDING_KEY),
    ])
      .then(([draft, pendingEmail]) => {
        if (!alive) return;
        setSetupPath(
          hasCompletedOnboardingIntro(draft, pendingEmail, user?.email) ? "/onboarding" : "/welcome",
        );
      })
      .catch(() => {
        if (alive) setSetupPath("/welcome");
      });
    return () => {
      alive = false;
    };
  }, [required, pending, user?.email]);

  if (!code) return <Redirect href="/field" />;
  if (pending) return null;

  if (required) {
    if (!setupPath) return null;
    return <Redirect href={{ pathname: setupPath, params: { invite: code } }} />;
  }

  return <Redirect href={{ pathname: "/field", params: { invite: code } }} />;
}