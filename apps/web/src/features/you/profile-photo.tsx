"use client";
import dynamic from "next/dynamic";
import { PortraitPicker } from "./portrait-picker";
const RacerStudio = dynamic(
  () => import("@fitness-battle/pursuit/racer").then((m) => m.RacerStudio),
  { ssr: false },
);
import { RankAvatar } from "@/ui/rank-symbol";
import { AppParagraph } from "@/ui/section";

import { useEffect, useRef, useState } from "react";
import {
  APP_ICON_PATHS, effectiveRankSymbol, portraitForAvatarEditor, type CompeteState, type Portrait,
} from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { createClient } from "@/lib/supabase/client";
import { uploadWebProfileAvatar, removeWebProfileAvatar } from "@/lib/profile/avatar-upload";
import { Sheet } from "@/ui/sheet";

/** Shared by Athlete and onboarding; all storage writes use the existing avatar helpers. */
export function ProfilePhoto({ state, email }: { state: CompeteState; email?: string | null }) {
  const { user } = useAuth();
  const { dispatch } = useCompete();
  const [picking, setPicking] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const pendingPortrait = useRef(false);
  const [open, setOpen] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const flight = useRef(false);
  const owner = useRef({ id: user?.id });
  if (owner.current.id !== user?.id) owner.current = { id: user?.id };
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function onAvatarChosen(file?: File, portraitChoice?: Portrait | null) {
    if (!file || !mounted.current || owner.current.id !== user?.id) return;
    if (flight.current) return;
    flight.current = true;
    const account = owner.current;
    const isCurrent = () => mounted.current && owner.current === account;
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
      if (!isCurrent() || (user && user.id !== account.id)) return;
      const newUrl = await uploadWebProfileAvatar({
        file,
        userId: user?.id,
        previousAvatarUrl: state.avatarUrl,
        supabase,
        // Signed-in athletes (email present) must use storage — never data URLs.
        requireStorage: Boolean(email),
      });
      if (isCurrent()) {
        dispatch({
          type: "set-avatar",
          avatarUrl: newUrl,
          ...(portraitChoice !== undefined ? { avatarPortrait: portraitChoice } : { avatarPortrait: null }),
          accountId: account.id,
        });
      }
    } catch (err) {
      if (isCurrent()) setAvatarError(
        err instanceof Error ? err.message : "Failed to upload photo.",
      );
    } finally {
      flight.current = false;
      if (isCurrent()) setAvatarBusy(false);
      if (isCurrent() && fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function onRemovePhoto() {
    if (flight.current) return;
    flight.current = true;
    const account = owner.current;
    const isCurrent = () => mounted.current && owner.current === account;
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
      if (!isCurrent() || (user && user.id !== account.id)) return;
      await removeWebProfileAvatar({
        userId: user?.id,
        previousAvatarUrl: state.avatarUrl,
        supabase,
      });
      if (isCurrent()) dispatch({ type: "set-avatar", avatarUrl: null, avatarPortrait: null, accountId: account.id });
    } catch (err) {
      if (isCurrent()) setAvatarError(
        err instanceof Error ? err.message : "Failed to remove photo.",
      );
    } finally {
      flight.current = false;
      if (isCurrent()) setAvatarBusy(false);
    }
  }

  return <div className="club-profile-photo">
    <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => void onAvatarChosen(e.target.files?.[0])} />
    <button type="button" className="focus-portrait" aria-label="Profile photo options" disabled={avatarBusy} onClick={() => setOpen(true)}>
      <RankAvatar
        rank={effectiveRankSymbol(state)}
        src={state.avatarUrl}
        name={state.name}
        size={144}
        fallback={<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={APP_ICON_PATHS.person} fill="currentColor" stroke="none" /></svg>}
      />
    </button>
    {avatarError && <AppParagraph typographyRole="body" role="alert" className="fb-error">{avatarError}</AppParagraph>}
    <Sheet open={open} title="Profile photo" body="" onClose={() => setOpen(false)} onClosed={() => {
      if (pendingPortrait.current) setPicking(true);
      pendingPortrait.current = false;
    }}>
      <button type="button" className="fb-btn" disabled={avatarBusy} onClick={() => { setOpen(false); fileInputRef.current?.click(); }}>Choose photo</button>
      <button type="button" className="fb-btn-line" disabled={avatarBusy} onClick={() => { pendingPortrait.current = true; setOpen(false); }}>Choose avatar</button>
      <button type="button" className="fb-btn-line" disabled={avatarBusy} onClick={() => { setOpen(false); setStudioOpen(true); }}>Customize 3D racer</button>
      {state.avatarUrl && <button type="button" className="fb-btn-line" disabled={avatarBusy} onClick={() => { setOpen(false); void onRemovePhoto(); }}>Delete photo</button>}
      <button type="button" className="fb-btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
    </Sheet>
    {picking && <PortraitPicker sport={state.primary} value={portraitForAvatarEditor(state)}
      onClose={() => setPicking(false)} onChoose={onAvatarChosen} />}
    {studioOpen && (
      <div role="dialog" aria-label="Customize 3D racer" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#eef1ec" }}>
        <RacerStudio
          assetsBaseUrl="/avatar"
          onCancel={() => setStudioOpen(false)}
          onUnavailable={() => setStudioOpen(false)}
          onSave={async ({ recipe, headshotJpegBase64 }) => {
            setStudioOpen(false);
            try {
              const supabase = createClient();
              await supabase.rpc("set_avatar_recipe", { p_recipe: recipe });
            } catch {
              /* Non-fatal if user is offline or guest. */
            }
            if (headshotJpegBase64) {
              const bytes = Uint8Array.from(atob(headshotJpegBase64), (ch) => ch.charCodeAt(0));
              const file = new File([bytes], "racer-avatar.jpg", { type: "image/jpeg" });
              void onAvatarChosen(file, null);
            }
          }}
        />
      </div>
    )}
  </div>;
}
