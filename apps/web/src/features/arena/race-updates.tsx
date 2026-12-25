"use client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { RankAvatar } from "@/ui/rank-symbol";
import { useCompetitionTimeline } from "./competition-timeline-context";
import {
  FIELD_BROADCAST_PRESETS,
  MAX_FREE_TEXT_MESSAGE_LENGTH,
  MESSAGE_REACTIONS,
  competeNow,
  competitionActivityLog,
  competitionMomentFeedEntries,
  competitionReplayTimeMs,
  formatCompetitionFeedTimestampForState,
  mergeContextualMessagesIntoFeed,
  validateFreeTextMessage,
  type CompeteState,
  type CompetitionMoment,
  type ContextualMessage,
  type MessageReactionKey,
  type MessageReactionSummary,
  type SportId,
} from "@fitness-battle/shared";
import { AppParagraph, AppText } from "@/ui/section";
import { CompeteIcon } from "./event-home";
import { useEventActivity } from "./use-event-activity";
import { useFieldMessages } from "./use-field-messages";

export function RaceUpdates({
  state,
  sport,
  active,
  moment,
  revealCount,
}: {
  state: CompeteState;
  sport: SportId;
  active: boolean;
  moment?: CompetitionMoment;
  revealCount?: number;
}) {
  const timeline = useCompetitionTimeline();
  const fallback = useEventActivity(state, sport, active && !timeline);
  const {
    messages: fieldMessages,
    setMessages: setFieldMessages,
    fieldId,
    canPost,
    userId,
  } = useFieldMessages(state, sport, active && !moment);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const completed = Math.floor(timeline?.cursor ?? 0);

  const activityRows = useMemo(() => {
    if (timeline?.index) return competitionActivityLog(timeline.index, [], completed);
    if (timeline) return [];
    if (!moment) return fallback.rows;
    if (fallback.scope !== "local") {
      if (revealCount === 0 && moment.plan.hasOvertake) {
        const latestId = state.activities.filter((activity) => activity.sport === sport).at(-1)?.id;
        if (latestId) return fallback.rows.filter((row) => !row.id.endsWith(`:${latestId}`));
      }
      return fallback.rows;
    }
    const passedBy = !moment.plan.hasOvertake && Boolean(moment.plan.passedByIds?.length);
    const youIndex = passedBy ? -1 : fallback.rows.findIndex((row) => row.actorId === "you");
    const entries = competitionMomentFeedEntries(
      moment,
      state.name,
      state.avatarUrl,
      fallback.rows[youIndex]?.at ?? fallback.rows[0]?.at ?? competeNow(state).toISOString(),
      revealCount,
    );
    return youIndex >= 0
      ? fallback.rows.flatMap((row, index) => (index === youIndex ? entries : [row]))
      : [...entries, ...fallback.rows];
  }, [timeline?.index, completed, fallback.rows, fallback.scope, moment, revealCount, sport, state]);

  const rows = useMemo(() => {
    const replayLimitMs =
      timeline?.index && completed < timeline.count
        ? competitionReplayTimeMs(timeline.index, completed)
        : null;
    const scopedMessages =
      replayLimitMs != null
        ? fieldMessages.filter((m) => Date.parse(m.createdAt) <= replayLimitMs)
        : fieldMessages;
    return mergeContextualMessagesIntoFeed(activityRows, scopedMessages);
  }, [activityRows, fieldMessages, timeline?.index, timeline?.count, completed]);

  const postToField = async (payload: { presetKey?: string; body?: string }) => {
    if (!fieldId || sending) return;
    setSending(true);
    setPostError(null);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scopeType: "week_field", scopeId: fieldId, ...payload }),
      });
      const json = (await res.json().catch(() => null)) as {
        message?: ContextualMessage;
        error?: string;
      } | null;
      if (!res.ok || !json?.message) {
        setPostError(json?.error ?? "Could not post message.");
        return;
      }
      setFieldMessages((prev) => [
        json.message!,
        ...prev.filter((m) => m.id !== json.message!.id),
      ]);
      if (payload.body) setDraft("");
    } catch {
      setPostError("Could not post message.");
    } finally {
      setSending(false);
    }
  };

  const toggleReaction = async (messageId: string, reactionKey: MessageReactionKey) => {
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(messageId)}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reactionKey }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { reactions?: MessageReactionSummary[] };
      if (Array.isArray(data.reactions)) {
        setFieldMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reactions: data.reactions } : m)),
        );
      }
    } catch {
      // Best-effort reaction toggle
    }
  };

  const deleteMessage = async (messageId: string) => {
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(messageId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setFieldMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
    } catch {
      // Ignore transient failure
    }
  };

  const reportMessage = async (messageId: string) => {
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(messageId)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "inappropriate" }),
      });
      if (res.ok) {
        setFieldMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
    } catch {
      // Ignore transient failure
    }
  };

  const loading = timeline ? !timeline.ready : fallback.loading;
  const error = timeline?.error ?? fallback.error;
  const retry = timeline?.retry ?? fallback.retry;
  const cursor = timeline?.cursor ?? rows.length;
  const feedReferenceMs = timeline?.index
    ? cursor >= timeline.count
      ? Date.parse(timeline.index.replay.through)
      : competitionReplayTimeMs(timeline.index, cursor)
    : Date.now();
  const reduced = useReducedMotion();
  const previous = useRef<{ cursor: number; ready: boolean; ids: Set<string> } | null>(null);
  const forward = previous.current?.ready === true && cursor > previous.current.cursor;
  useLayoutEffect(() => {
    previous.current = {
      cursor,
      ready: timeline ? timeline.ready : !fallback.loading,
      ids: new Set(rows.map((row) => row.id)),
    };
  }, [rows, cursor, timeline?.ready, fallback.loading]);
  if (!active) return null;

  return (
    <section className="race-updates" aria-label="Race updates">
      {canPost ? (
        <div style={{ display: "grid", gap: 8, marginBottom: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {FIELD_BROADCAST_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                className="fb-btn-line"
                disabled={sending}
                onClick={() => void postToField({ presetKey: preset.key })}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <form
            style={{ display: "flex", gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              const validated = validateFreeTextMessage(draft);
              if (!validated.ok) {
                setPostError("Enter a short valid note.");
                return;
              }
              void postToField({ body: validated.body });
            }}
          >
            <input
              type="text"
              value={draft}
              maxLength={MAX_FREE_TEXT_MESSAGE_LENGTH}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Post a note to the field…"
              aria-label="Field message"
              style={{ flex: 1, padding: "6px 10px", borderRadius: 10, border: "1px solid var(--line)" }}
            />
            <button type="submit" className="fb-btn-line" disabled={sending || !draft.trim()}>
              Post
            </button>
          </form>
          {postError ? <AppText role="caption" secondary>{postError}</AppText> : null}
        </div>
      ) : null}

      {error ? (
        <div role="status">
          <AppParagraph>{error}</AppParagraph>
          <button type="button" className="fb-btn-line" onClick={() => retry()}>
            Retry
          </button>
        </div>
      ) : loading ? (
        <AppParagraph typographyRole="caption">Loading race updates…</AppParagraph>
      ) : (
        <>
          {!rows.length && (
            <AppParagraph className="ui-text-secondary">
              No activity at this point in the race.
            </AppParagraph>
          )}
          <ol>
            {rows.map((row) => (
              <motion.li
                key={row.id}
                layout={!reduced}
                initial={
                  !reduced && forward && !previous.current?.ids.has(row.id)
                    ? { opacity: 0, y: -16 }
                    : false
                }
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduced ? 0 : 0.24 }}
              >
                {!row.movement ? (
                  <RankAvatar rank="beginner" src={row.avatarUrl} name={row.actorName} size={48} />
                ) : (
                  <span className="race-update-icon">
                    <CompeteIcon name="distance" size={22} />
                  </span>
                )}
                <div>
                  <AppText role="label">{row.title}</AppText>
                  <AppText role="caption" secondary>
                    {row.detail}
                  </AppText>
                  <time dateTime={row.at}>
                    {formatCompetitionFeedTimestampForState(state, row.at, feedReferenceMs)}
                  </time>
                  {row.message && userId ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                      {MESSAGE_REACTIONS.map((opt) => {
                        const summary = row.message!.reactions?.find((r) => r.key === opt.key);
                        const count = summary?.count ?? 0;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            className="fb-btn-line"
                            onClick={() => void toggleReaction(row.message!.id, opt.key)}
                          >
                            {opt.emoji}
                            {count > 0 ? ` ${count}` : ""}
                          </button>
                        );
                      })}
                      {row.message.senderAthleteId === userId ? (
                        <button
                          type="button"
                          className="fb-btn-line"
                          onClick={() => void deleteMessage(row.message!.id)}
                        >
                          Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="fb-btn-line"
                          onClick={() => void reportMessage(row.message!.id)}
                        >
                          Report
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              </motion.li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
