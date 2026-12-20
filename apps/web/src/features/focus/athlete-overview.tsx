"use client";
import { AthleteCrest } from "@/features/athlete-card/athlete-crest";
import { EffortTrend } from "@/features/progress/effort-trend";
import { AppParagraph, AppText, SectionHeader, typographyStyle } from "@/ui/section";
import { ProfilePhoto } from "@/features/you/profile-photo";
import { useCompete } from "@/components/compete-context";
import {
  athleteCardHighlightCatalog,
  ATHLETE_CARD_HIGHLIGHT_LIMIT,
  athleteCardModel,
  clubLifetimeTotals,
  defaultAthleteCardHighlightIds,
  distanceUnitLabel,
  effectiveRankSymbol,
  RANK_SYMBOLS,
  unlockedRankSymbols,
  formatDistanceM,
  type CompeteState,
  type ProfileGender,
  type RankSymbolId,
} from "@fitness-battle/shared";
import { CountryCombobox } from "@/ui/country-combobox";
import { useEffect, useState } from "react";

export function AthleteOverview({
  state,
  email,
  offlineMode,
  openProfileEdit = false,
  sections = "profile",
  onEditProfile,
}: {
  state: CompeteState;
  email?: string | null;
  offlineMode?: boolean;
  openProfileEdit?: boolean;
  /** Profile card on Athlete; lifetime totals + effort chart on Progress. */
  sections?: "profile" | "progress";
  onEditProfile?: () => void;
}) {
  const { dispatch } = useCompete();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(state.name);
  const [city, setCity] = useState(state.city);
  const [gender, setGender] = useState<ProfileGender | "">(state.gender ?? "");
  const [countryCode, setCountryCode] = useState(state.countryCode ?? "");
  const [cardHighlights, setCardHighlights] = useState<string[] | undefined>(state.cardHighlights);
  const [rankSymbol, setRankSymbol] = useState<RankSymbolId | null>(state.rankSymbol ?? null);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (!openProfileEdit) return;
    setName(state.name);
    setCity(state.city);
    setGender(state.gender ?? "");
    setCountryCode(state.countryCode ?? "");
    setRankSymbol(state.rankSymbol ?? null);
    setEditing(true);
  }, [openProfileEdit, state.name, state.city, state.gender, state.countryCode, state.rankSymbol]);

  const season = clubLifetimeTotals(state);
  const unit = distanceUnitLabel(state.units);
  const highlightCatalog = athleteCardHighlightCatalog(state);
  const activeHighlightIds = cardHighlights ?? defaultAthleteCardHighlightIds(state);
  const unlockedDesigns = unlockedRankSymbols(state);
  const activeDesign = effectiveRankSymbol(editing ? { ...state, rankSymbol } : state);

  useEffect(() => setCardHighlights(state.cardHighlights), [state.cardHighlights]);
  useEffect(() => setRankSymbol(state.rankSymbol ?? null), [state.rankSymbol]);

  function saveHighlights(next: string[] | undefined) {
    setCardHighlights(next);
    dispatch({ type: "set-card-highlights", cardHighlights: next });
  }

  function toggleHighlight(id: string) {
    if (activeHighlightIds.includes(id)) {
      saveHighlights(activeHighlightIds.filter((item) => item !== id));
    } else if (activeHighlightIds.length < ATHLETE_CARD_HIGHLIGHT_LIMIT) {
      saveHighlights([...activeHighlightIds, id]);
    }
  }

  const showProfile = sections === "profile";
  const showProgress = sections === "progress";

  const previewModel = athleteCardModel(
    editing
      ? {
          ...state,
          name: name.trim() || state.name,
          city: city.trim(),
          gender: gender || null,
          countryCode: countryCode || null,
          cardHighlights,
          rankSymbol,
        }
      : state,
  );

  return (
    <>
      {showProfile ? (
        <>
          <AthleteCrest key={email ?? "guest"} model={previewModel} />
          {editing ? (
            <section
              className="focus-profile-card is-editing"
              aria-label="Edit athlete profile"
            >
              <ProfilePhoto state={state} email={email} />
              <div className="focus-profile-card-copy" style={{ flex: 1 }}>
                <label className="fb-field" style={{ marginBottom: 8 }}>
                  <AppText role="field">Display name</AppText>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    maxLength={32}
                  />
                </label>
                <label className="fb-field" style={{ marginBottom: 12 }}>
                  <AppText role="field">Location / City</AppText>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City, Region"
                    maxLength={48}
                  />
                </label>
                <label className="fb-field" style={{ marginBottom: 12 }}>
                  <AppText role="field">Gender</AppText>
                  <select value={gender} onChange={(e) => setGender(e.target.value as ProfileGender | "")}>
                    <option value="">Prefer not to say</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <CountryCombobox value={countryCode} onChange={setCountryCode} />
                {profileError ? (
                  <AppParagraph typographyRole="body" className="fb-error" role="alert" style={{ ...typographyStyle("body"), marginBottom: 8 }}>
                    {profileError}
                  </AppParagraph>
                ) : null}
                <div className="fb-row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="fb-btn"
                    style={{ ...typographyStyle("label"), padding: "6px 14px" }}
                    onClick={() => {
                      const trimmedName = name.trim();
                      if (!trimmedName) {
                        setProfileError("Display name cannot be empty.");
                        return;
                      }
                      setProfileError(null);
                      dispatch({ type: "rename", name: trimmedName });
                      dispatch({ type: "set-city", city: city.trim() });
                      dispatch({ type: "set-gender", gender: gender || null });
                      dispatch({ type: "set-country", countryCode: countryCode || null });
                      if (rankSymbol !== (state.rankSymbol ?? null)) {
                        dispatch({ type: "set-rank-symbol", rankSymbol });
                      }
                      setEditing(false);
                    }}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    className="fb-btn-line"
                    style={{ ...typographyStyle("label"), padding: "6px 14px" }}
                    onClick={() => {
                      setName(state.name);
                      setCity(state.city);
                      setGender(state.gender ?? "");
                      setCountryCode(state.countryCode ?? "");
                      setCardHighlights(state.cardHighlights);
                      setRankSymbol(state.rankSymbol ?? null);
                      setProfileError(null);
                      setEditing(false);
                    }}
                  >
                    Cancel
                  </button>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <div className="fb-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <AppText role="field">Card highlights ({activeHighlightIds.length}/{ATHLETE_CARD_HIGHLIGHT_LIMIT})</AppText>
                    {cardHighlights !== undefined ? (
                      <button
                        type="button"
                        className="fb-btn-line"
                        style={{ ...typographyStyle("caption"), padding: "2px 8px" }}
                        onClick={() => saveHighlights(undefined)}
                      >
                        Reset to PBs
                      </button>
                    ) : null}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
                    {highlightCatalog.map((item) => {
                      const selected = activeHighlightIds.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={selected ? "fb-btn" : "fb-btn-line"}
                          style={{ ...typographyStyle("caption"), padding: "6px 8px", textAlign: "left" }}
                          onClick={() => toggleHighlight(item.id)}
                        >
                          {item.label}: {item.value}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <AppText role="field">Card design</AppText>
                  <div role="radiogroup" aria-label="Card design" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6, marginTop: 6 }}>
                    {RANK_SYMBOLS.map((symbol) => {
                      const unlocked = unlockedDesigns.includes(symbol.id);
                      const selected = activeDesign === symbol.id;
                      return (
                        <button
                          key={symbol.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={!unlocked}
                          className={selected ? "fb-btn" : "fb-btn-line"}
                          style={{ ...typographyStyle("caption"), padding: "6px 8px", opacity: unlocked ? 1 : 0.45 }}
                          onClick={() => setRankSymbol(symbol.id)}
                        >
                          {unlocked ? symbol.name : `${symbol.name} · Locked`}
                        </button>
                      );
                    })}
                  </div>
                </div>

              </div>
            </section>
          ) : (
            <button type="button" className="fb-btn-line" onClick={() => {
              if (onEditProfile) onEditProfile();
              else {
                setName(state.name);
                setCity(state.city);
                setGender(state.gender ?? "");
                setCountryCode(state.countryCode ?? "");
                setCardHighlights(state.cardHighlights);
                setRankSymbol(state.rankSymbol ?? null);
                setEditing(true);
              }
            }}>Edit profile</button>
          )}
        </>
      ) : null}

      {showProgress ? (
      <section className="focus-season-strip" aria-label="Lifetime totals">
        <SectionHeader title="Lifetime totals"/>
        <div className="focus-season-stats">
          <div>
            <AppText role="metric">{formatDistanceM(season.meters, state.units)}</AppText>
            <AppText role="caption" secondary>{unit} total</AppText>
          </div>
          <div>
            <AppText role="metric">{season.sessions}</AppText>
            <AppText role="caption" secondary>sessions</AppText>
          </div>
          <div>
            <AppText role="metric">{season.weeks}</AppText>
            <AppText role="caption" secondary>settled weeks</AppText>
          </div>
          <div>
            <AppText role="metric">{state.lifetimeOvertakes}</AppText>
            <AppText role="caption" secondary>overtakes</AppText>
          </div>
        </div>
      </section>
      ) : null}

      {showProgress ? <EffortTrend state={state} email={email} /> : null}
    </>
  );
}