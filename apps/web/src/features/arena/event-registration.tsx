"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { COMPETE_ART_COLORS, competeNow, eventRegistration, entryBarcode, registrationDetailCards, registrationTicketRows, type CompeteEvent, type CompeteState } from "@fitness-battle/shared";
import { BackButton } from "@/ui/back-button";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { motion, useReducedMotion } from "motion/react";
import { WaveCountdown } from "@/ui/wave-countdown";
import { CompeteIcon, EventArt } from "./event-home";
import { CoursePreview } from "./course-preview";

function TicketHeader({ event, tag, title, subtitle }: { event: CompeteEvent; tag: string; title: string; subtitle?: string }) {
  return (
    <div className="registration-ticket-art">
      <EventArt event={event} credential />
      <div className="registration-ticket-art-top">
        <span className="registration-ticket-badge"><CompeteIcon name={event} size={22} /></span>
        <AppText role="field" className="registration-ticket-tag">{tag}</AppText>
      </div>
      <div className="registration-ticket-art-copy">
        <AppHeading role="display">{title}</AppHeading>
        {subtitle && <AppText role="body" className="registration-ticket-sub">{subtitle}</AppText>}
      </div>
    </div>
  );
}

function TicketStub({ status, barcode }: { status: string; barcode: number[] }) {
  return (
    <div className="registration-ticket-stub">
      <div className="registration-stub-meta">
        <AppText role="caption" secondary>YOUR ENTRY</AppText>
        <AppText role="caption" secondary>{status}</AppText>
      </div>
      <span className="registration-barcode" aria-hidden="true">
        {barcode.map((width, i) => <i key={i} style={{ flexGrow: width }} />)}
      </span>
    </div>
  );
}

export function EventRegistration({
  state,
  event,
  busy,
  error,
  registered,
  crew = false,
  ticketOnly = false,
  showCourseMap = false,
  hideTicketAction = false,
  onBack,
  onClaim,
  onView,
}: {
  state: CompeteState;
  event: CompeteEvent;
  busy: boolean;
  error: string;
  registered: boolean;
  crew?: boolean;
  ticketOnly?: boolean;
  showCourseMap?: boolean;
  hideTicketAction?: boolean;
  onBack?: () => void;
  onClaim(): void;
  onView(): void;
}) {
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.18 };
  const [step, setStep] = useState(registered || ticketOnly ? 1 : 0);
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const [claiming, setClaiming] = useState(false);
  const claimed = registered;
  const claimPending = !claimed && (busy || claiming);
  useEffect(() => { if (registered || error) setClaiming(false); }, [registered, error]);

  const now = competeNow(state);
  const detail = eventRegistration(state, event, now);
  const ruleCards = registrationDetailCards(detail);
  const ticketRows = registrationTicketRows(detail).filter(row => !ticketOnly || row.label === "Starts" || row.label === "Scoring");
  const barcode = entryBarcode(`${event}:${detail.start}`);
  const eventTag = crew ? "Crew Derby" : "Weekly event";

  return (
    <div className="event-registration" data-compact={ticketOnly} style={{ "--registration-color": COMPETE_ART_COLORS[event] } as CSSProperties}>
      <div className="registration-stage">
        {!ticketOnly && <motion.div
          initial={false}
          animate={{ opacity: step === 0 ? 1 : 0, x: step === 0 ? 0 : -12 }}
          transition={transition}
          className="registration-step"
          inert={step !== 0}
          aria-hidden={step !== 0}
          style={{ pointerEvents: step === 0 ? "auto" : "none" }}
        >
            <div className="registration-hero">
              <EventArt event={event} credential />
              <div className="registration-hero-top">
                <span className="registration-ticket-badge"><CompeteIcon name={event} size={22} /></span>
                <AppText role="field" className="registration-ticket-tag">{eventTag.toUpperCase()}</AppText>
              </div>
              <div className="registration-hero-meta">
                <AppHeading role="display">{detail.name}</AppHeading>
              </div>
              <AppParagraph typographyRole="support" className="registration-hero-desc">{detail.description}</AppParagraph>
              <div className="registration-field-box">
                <div className="registration-mysteries" aria-label="You and seven mystery athletes">
                  {Array.from({ length: 8 }, (_, i) => (
                    <AppText as="span" role={i === 0 ? "field" : "caption"} key={i} className={i === 0 ? "is-you" : undefined} style={{ animationDelay: `${800 + i * 65}ms` }}>
                      {i === 0 ? "You" : "?"}
                    </AppText>
                  ))}
                </div>
                <AppText role="caption" className="registration-hero-note">You’ll see the other athletes when the event starts.</AppText>
              </div>
            </div>
            <AppText role="caption" secondary>{crew ? "Crew entry" : "Individual entry"}</AppText>

            <div className="registration-rules">
              <div className="registration-rules-head">
                <AppText role="label">How this race works</AppText>
                <AppText role="caption" secondary>Tap a card to learn more</AppText>
              </div>
              <div className="registration-rule-grid">
                {ruleCards.map((item, i) => {
                  const isFlipped = Boolean(flipped[i]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="registration-rule-card"
                      data-flipped={isFlipped}
                      aria-pressed={isFlipped}
                      aria-label={`${item.title}, ${item.summary}. ${isFlipped ? item.detail : "Tap to see details."}`}
                      onClick={() => setFlipped(prev => ({ ...prev, [i]: !prev[i] }))}
                    >
                      <span className="registration-rule-inner">
                        <span className="registration-rule-face registration-rule-front" aria-hidden={isFlipped}>
                          <span className="registration-rule-flip" aria-hidden="true"><CompeteIcon name="replay" size={14} /></span>
                          <span className="registration-detail-icon"><CompeteIcon name={item.icon} size={20} /></span>
                          <span className="registration-rule-copy">
                            <AppText role="label">{item.title}</AppText>
                            <AppText role="caption" secondary>{item.summary}</AppText>
                          </span>
                        </span>
                        <span className="registration-rule-face registration-rule-back" aria-hidden={!isFlipped}>
                          <span className="registration-rule-back-head">
                            <span className="registration-rule-back-title">
                              <AppText role="label">{item.title}</AppText>
                              {item.footnote && <AppText role="field" className="registration-rule-footnote">{item.footnote}</AppText>}
                            </span>
                            <span className="registration-rule-flip" aria-hidden="true"><CompeteIcon name="replay" size={14} /></span>
                          </span>
                          <AppText role="caption" secondary>{item.detail}</AppText>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="registration-step-actions">
              <button type="button" className="fb-btn" onClick={() => setStep(1)}>Continue →</button>
            </div>
        </motion.div>}

        <motion.div
          initial={false}
          animate={{ opacity: step === 1 ? 1 : 0, x: step === 1 ? 0 : 12 }}
          transition={transition}
          className="registration-ticket-scene registration-step"
          inert={step !== 1}
          aria-hidden={step !== 1}
          style={{ pointerEvents: step === 1 ? "auto" : "none" }}
        >
            <div className="registration-ticket" data-claimed={claimed}>
              <div className="registration-face registration-front" inert={claimed} aria-hidden={claimed}>
                <TicketHeader
                  event={event}
                  tag={eventTag.toUpperCase()}
                  title="Your spot is ready."
                />
                <div className="registration-ticket-body">
                  <div className="registration-ticket-title-row">
                    <AppHeading>{detail.name}</AppHeading>
                    <AppText role="caption" className="registration-format-pill">{crew ? "Crew" : "Individual"}</AppText>
                  </div>
                  <div className="registration-ticket-rows">
                    {ticketRows.map(row => (
                      <div key={row.label}><AppText role="caption" secondary>{row.label}</AppText><AppText role="label">{row.value}</AppText></div>
                    ))}
                  </div>
                  <TicketStub status="READY TO CLAIM" barcode={barcode} />
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  {onBack && <BackButton disabled={busy || claimPending} onClick={onBack} />}
                  <button
                    type="button"
                    className="fb-btn" style={{ flex: 1 }}
                    disabled={claimPending || claimed}
                    onClick={() => { setClaiming(true); onClaim(); }}
                  >
                    {claimPending ? "Claiming your spot…" : ticketOnly ? "Continue" : "Claim your spot"}
                  </button></div>
                </div>
              </div>

              <div className="registration-face registration-back" inert={!claimed} aria-hidden={!claimed}>
                <TicketHeader
                  event={event}
                  tag=""
                  title="You’re on the start list."
                />
                <div className="registration-ticket-body">
                  {showCourseMap && event !== "sleep" && (
                    <div className="registration-course-map" style={{ borderRadius: 12, overflow: "hidden", marginBottom: 12 }}>
                      <CoursePreview sport={event} queued={false} state={state} discovery={ticketOnly} />
                    </div>
                  )}
                  <div className="registration-ticket-countdown" style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
                    <AppText role={ticketOnly ? "display" : "body"} secondary>Your wave starts in</AppText>
                    {claimed && <WaveCountdown start={detail.start} now={now} />}
                  </div>
                  <div className="registration-entry-stamp" aria-label={`${detail.name}, ${detail.dateRange}, ${detail.stampYear}`}>
                    <CompeteIcon name={event} size={30} />
                    <div>
                      <AppText role="label">{detail.name}</AppText>
                      <AppText role="caption">{detail.dateRange} · {detail.stampYear}</AppText>
                    </div>
                  </div>
                  <TicketStub status="" barcode={barcode} />
                  {!hideTicketAction && (
                    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    {onBack && <BackButton disabled={busy || claimPending} onClick={onBack} />}
                    <button type="button" className="fb-btn" style={{ flex: 1 }} disabled={busy} onClick={onView}>
                      {ticketOnly ? "Continue" : `View ${Date.parse(detail.start) > now.getTime() ? "upcoming race" : "race"} →`}
                    </button></div>
                  )}
                </div>
              </div>
            </div>
        </motion.div>
      </div>

      <span className="sr-only" role="status">{registered ? "You’re on the start list." : ""}</span>
      {error && <AppParagraph typographyRole="caption" role="alert">{error}</AppParagraph>}
    </div>
  );
}
