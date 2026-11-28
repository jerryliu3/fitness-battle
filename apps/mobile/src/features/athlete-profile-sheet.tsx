import { useFocusStyles } from "../ui/focus";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { SPORTS, athleteCardModel, athleteCardModelForPeer, formatMemberSince, shellTabFromPath, type AthleteCardModel } from "@fitness-battle/shared";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { requestApi } from "../lib/api";
import { mobileEnv } from "../lib/env";
import { useCompeteStore } from "../lib/compete-store";
import { supabase } from "../lib/supabase";
import { FocusButton, FocusSheet } from "../ui/focus";
import { AppText, SectionHeader } from "../ui/section";
import { AppIcon } from "../ui/app-icon";
import { AthleteCrest } from "./athlete-crest";

export type AthleteProfileSelection = {
  id: string;
  name: string;
  avatarUrl?: string | null;
  you?: boolean;
  score?: number | null;
  contextLabel?: string;
  contextValue?: string;
  contextDetail?: string;
};

type PublicProfile = {
  city: string | null;
  country_code: string | null;
  created_at: string;
  lifetime_overtakes: number | null;
  primary_sport: string | null;
};
const isAccountId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

function athleteProfileReturnTo(pathname: string): string {
  const tab = shellTabFromPath(pathname);
  if (tab) return `/${tab.id}`;
  if (pathname === "/crew-members" || pathname.startsWith("/crew-members/")) return "/field";
  return "/today";
}

export function AthleteProfileSheet({ athlete, onClose }: { athlete: AthleteProfileSelection | null; onClose: () => void }) {
  const f = useFocusStyles();

  const { user, accessToken, offlineMode } = useAuth();
  const { state } = useCompeteStore();
  const router = useRouter();
  const pathname = usePathname();
  const { blocks, ready: blocksReady, setBlocked } = useAthleteBlocks();
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [remoteCard, setRemoteCard] = useState<AthleteCardModel | null>(null);
  const [openOwnPage, setOpenOwnPage] = useState(false);
  const [pendingFullProfile, setPendingFullProfile] = useState<Record<string, string> | null>(null);
  const [reporting, setReporting] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const key = `${user?.id ?? ""}:${athlete?.id ?? ""}`;
  const current = useRef(key);
  current.current = key;
  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    setRemoteCard(null);
    setConfirmBlock(false);
    setReporting(false);
    setMessage("");
    setNotice("");
    setBusy(false);
    if (athlete && !athlete.you && user && !offlineMode && isAccountId(athlete.id)) {
      setProfileLoading(true);
      void Promise.all([
        supabase
          .from("profiles")
          .select("city, country_code, created_at, lifetime_overtakes, primary_sport")
          .eq("id", athlete.id)
          .maybeSingle(),
        accessToken
          ? requestApi<{ card?: AthleteCardModel }>(
              mobileEnv.apiUrl,
              accessToken,
              `/api/athletes/${encodeURIComponent(athlete.id)}/profile`,
              { cacheMs: 30_000 },
            ).catch(() => null)
          : Promise.resolve(null),
      ])
        .then(([{ data }, payload]) => {
          if (cancelled) return;
          if (data) setProfile(data as PublicProfile);
          if (payload?.card) setRemoteCard(payload.card);
        })
        .finally(() => {
          if (!cancelled) setProfileLoading(false);
        });
    } else {
      setProfileLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [accessToken, athlete?.id, athlete?.you, user?.id, offlineMode]);
  async function submitReport() {
    if (!athlete || busy || message.trim().length < 10) return;
    const targetKey = key;
    setBusy(true);
    setNotice("");
    try {
      const result = await requestApi<{ sent?: boolean }>(mobileEnv.apiUrl, accessToken, "/api/issues", {
        body: { message: `Athlete report\nReported account: ${athlete.id}\n\n${message.trim()}` },
      });
      if (!result.sent) throw new Error("Your report could not be sent. Please try again.");
      if (current.current === targetKey) {
        setReporting(false);
        setMessage("");
        setNotice("Report sent to the support team.");
      }
    } catch (error) {
      if (current.current === targetKey) setNotice(error instanceof Error ? error.message : "Could not send your report.");
    } finally {
      if (current.current === targetKey) setBusy(false);
    }
  }
  const isBlocked = Boolean(athlete && blocks.some((item) => item.id === athlete.id));
  async function toggleBlock() {
    if (!athlete || busy) return;
    const targetKey = key;
    const next = !isBlocked;
    setBusy(true);
    setNotice("");
    try {
      await setBlocked(athlete.id, next);
      if (current.current === targetKey) {
        setConfirmBlock(false);
        setNotice(next ? "Athlete blocked." : "Athlete unblocked.");
      }
    } catch (error) {
      if (current.current === targetKey) setNotice(error instanceof Error ? error.message : "Could not update this block.");
    } finally {
      if (current.current === targetKey) setBusy(false);
    }
  }
  const own = athlete?.you && state ? state : null;
  const city = own?.city ?? profile?.city;
  const countryCode = own?.countryCode ?? profile?.country_code;
  const sport = own?.primary ?? profile?.primary_sport;
  const sportName = SPORTS.find((item) => item.id === sport)?.name;
  const joined = athlete?.you ? user?.createdAt : profile?.created_at;
  const memberSince = joined ? formatMemberSince(joined) : null;
  const cardModel = useMemo(() => {
    if (!athlete) return null;
    if (athlete.you && state?.ratings?.length) {
      return { ...athleteCardModel(state), memberSince };
    }
    if (remoteCard) return remoteCard;
    return athleteCardModelForPeer({
      name: athlete.name,
      avatarUrl: athlete.avatarUrl,
      score: athlete.score,
      city,
      countryCode,
      overtakes: own?.lifetimeOvertakes ?? profile?.lifetime_overtakes ?? undefined,
      memberSince,
      sport: sportName,
    });
  }, [athlete, city, countryCode, memberSince, own?.lifetimeOvertakes, profile?.lifetime_overtakes, remoteCard, sportName, state]);
  const resolvedScore = remoteCard?.score ?? athlete?.score ?? null;
  const fullProfileParams = athlete
    ? {
        id: athlete.id,
        name: athlete.name,
        ...(athlete.avatarUrl ? { avatarUrl: athlete.avatarUrl } : {}),
        ...(resolvedScore != null ? { score: String(resolvedScore) } : {}),
        ...(athlete.contextLabel ? { contextLabel: athlete.contextLabel } : {}),
        ...(athlete.contextValue ? { contextValue: athlete.contextValue } : {}),
        ...(athlete.contextDetail ? { contextDetail: athlete.contextDetail } : {}),
        returnTo: athleteProfileReturnTo(pathname),
      }
    : null;
  return (
    <FocusSheet
      open={!!athlete}
      title="Athlete profile"
      onClose={onClose}
      onClosed={() => {
        if (openOwnPage) {
          setOpenOwnPage(false);
          router.navigate("/athlete");
          return;
        }
        if (pendingFullProfile) {
          setPendingFullProfile(null);
          router.push({ pathname: "/athlete-profile", params: pendingFullProfile });
        }
      }}
    >
      {athlete ? (
        <View style={{ gap: 20 }}>
          {cardModel ? (
            <View style={{ gap: 14 }}>
              {profileLoading ? (
                <View style={{ minHeight: 430, justifyContent: "center", alignItems: "center" }}>
                  <ActivityIndicator size="small" />
                </View>
              ) : (
                <AthleteCrest model={cardModel} />
              )}
              {!athlete.you && isAccountId(athlete.id) ? (
                <View style={{ alignItems: "center" }}>
                  <FocusButton
                    label="View full profile"
                    secondary
                    onPress={() => {
                      onClose();
                      if (fullProfileParams) {
                        router.push({ pathname: "/athlete-profile", params: fullProfileParams });
                      }
                    }}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
          {athlete.contextValue ? (
            <View style={f.section}>
              <SectionHeader title={athlete.contextLabel ?? "Summary"} />
              <AppText role="display">{athlete.contextValue}</AppText>
              {athlete.contextDetail ? <AppText role="body" secondary>{athlete.contextDetail}</AppText> : null}
            </View>
          ) : null}
          {!athlete.you && isAccountId(athlete.id) && user ? (
            reporting ? (
              <View style={{ gap: 10 }}>
                <AppText role="heading">Report {athlete.name}?</AppText>
                <AppText role="body" secondary>
                  Tell us what happened. Your report goes to the support team when you confirm.
                </AppText>
                <TextInput
                  accessibilityLabel="Reason for reporting this athlete"
                  multiline
                  style={[f.input, { minHeight: 100, textAlignVertical: "top" }]}
                  value={message}
                  onChangeText={setMessage}
                  maxLength={4900}
                  editable={!busy}
                />
                <FocusButton label="Send report" busy={busy} disabled={message.trim().length < 10} onPress={() => void submitReport()} />
                <FocusButton label="Cancel" secondary disabled={busy} onPress={() => setReporting(false)} />
              </View>
            ) : confirmBlock ? (
              <View style={{ gap: 10 }}>
                <AppText role="heading">
                  {isBlocked ? "Unblock" : "Block"} {athlete.name}?
                </AppText>
                <AppText role="body" secondary>
                  {isBlocked
                    ? "They will be visible again and may be matched with you in future fields."
                    : "They will be hidden from your view and you won't be matched in future fields. Existing standings stay the same."}
                </AppText>
                <FocusButton
                  label={busy ? "Saving…" : isBlocked ? "Confirm unblock" : "Confirm block"}
                  disabled={busy || !blocksReady}
                  onPress={() => void toggleBlock()}
                />
                <FocusButton label="Cancel" secondary disabled={busy} onPress={() => setConfirmBlock(false)} />
              </View>
            ) : (
              <View style={[f.row, { gap: 24 }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isBlocked ? "Unblock athlete" : "Block athlete"}
                  disabled={!blocksReady || busy}
                  onPress={() => {
                    setNotice("");
                    setConfirmBlock(true);
                  }}
                  style={[f.row, { gap: 8, minHeight: 44 }]}
                >
                  <AppIcon name="block" size={18} />
                  <AppText role="label">{isBlocked ? "Unblock" : "Block"}</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Report athlete"
                  onPress={() => {
                    setNotice("");
                    setReporting(true);
                  }}
                  style={[f.row, { gap: 8, minHeight: 44 }]}
                >
                  <AppIcon name="compete" size={18} />
                  <AppText role="label">Report</AppText>
                </Pressable>
              </View>
            )
          ) : null}
          {notice ? <AppText role="body" secondary accessibilityLiveRegion="polite">{notice}</AppText> : null}
          {athlete.you ? (
            <FocusButton
              label="Your Athlete page"
              secondary
              onPress={() => {
                setOpenOwnPage(true);
                onClose();
              }}
            />
          ) : null}
        </View>
      ) : null}
    </FocusSheet>
  );
}