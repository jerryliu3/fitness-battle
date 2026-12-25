import type { CompetitionMoment } from "./competition-moments";
import type { SportId } from "./compete/sports";
import { SPORT_IDS } from "./compete/sports";
import { findSynthetic } from "./matching/synthetic-bank";

export type MessageScopeType =
  | "week_field"
  | "crew"
  | "special_event_heat"
  | "special_event_edition";

export type MessageTriggerType = "overtake" | "crew_activity" | "manual";

export type MessageTone = "motivate" | "tease" | "respect";

export interface MessagePreset {
  key: string;
  trigger: MessageTriggerType;
  tone: MessageTone;
  label: string;
  body: string;
}

export interface ContextualMessageRecipient {
  athleteId: string;
  name: string;
  avatarUrl?: string;
}

export interface ContextualMessageContext {
  sport?: SportId;
  fromPlace?: number;
  toPlace?: number;
}

export interface ContextualMessage {
  id: string;
  scopeType: MessageScopeType;
  scopeId: string;
  senderAthleteId: string;
  senderName: string;
  senderAvatarUrl?: string;
  triggerType: MessageTriggerType;
  triggerRefId?: string | null;
  presetKey?: string | null;
  body: string;
  context: ContextualMessageContext;
  recipients: ContextualMessageRecipient[];
  createdAt: string;
}

export interface CompetitionFeedRow {
  id: string;
  at: string;
  simulated: boolean;
  actorId: string;
  actorName: string;
  avatarUrl?: string | null;
  title: string;
  detail: string;
  movement: boolean;
  message?: ContextualMessage;
}

export const OVERTAKE_MESSAGE_GRACE_MS = 24 * 60 * 60 * 1000;

export const OVERTAKE_MESSAGE_PRESETS: readonly MessagePreset[] = [
  {
    key: "overtake_catch_me",
    trigger: "overtake",
    tone: "tease",
    label: "Catch me if you can.",
    body: "Catch me if you can.",
  },
  {
    key: "overtake_on_your_left",
    trigger: "overtake",
    tone: "tease",
    label: "On your left.",
    body: "On your left.",
  },
  {
    key: "overtake_your_move",
    trigger: "overtake",
    tone: "tease",
    label: "Your move.",
    body: "Your move.",
  },
  {
    key: "overtake_chase_is_on",
    trigger: "overtake",
    tone: "tease",
    label: "The chase is on.",
    body: "The chase is on.",
  },
  {
    key: "overtake_keep_pushing",
    trigger: "overtake",
    tone: "motivate",
    label: "Keep pushing!",
    body: "Keep pushing!",
  },
  {
    key: "overtake_respect",
    trigger: "overtake",
    tone: "respect",
    label: "Tough one to pass. Respect.",
    body: "Tough one to pass. Respect.",
  },
] as const;

export function findMessagePreset(
  key: string | null | undefined,
  trigger: MessageTriggerType = "overtake",
): MessagePreset | null {
  if (!key) return null;
  return (
    OVERTAKE_MESSAGE_PRESETS.find(
      (preset) => preset.key === key && preset.trigger === trigger,
    ) ?? null
  );
}

/** UI guard matching backend eligibility (excludes pre-migration receipts without fieldId). */
export function canPromptOvertakeMessage(
  moment: Pick<CompetitionMoment, "receiptId" | "fieldId" | "periodEnd" | "plan"> | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!moment?.receiptId || !moment.fieldId) return false;
  if (!moment.plan.hasOvertake || moment.plan.overtakenIds.length === 0) return false;
  if (moment.periodEnd) {
    const endMs = Date.parse(moment.periodEnd);
    if (Number.isFinite(endMs) && nowMs >= endMs + OVERTAKE_MESSAGE_GRACE_MS) {
      return false;
    }
  }
  return true;
}

/** Resolve deterministic synthetic athlete display name from canonical `synth:<sport>:<index>` ID. */
export function resolveSyntheticAthleteName(athleteId: string): string | null {
  const match = /^synth:([a-z]+):(\d+)$/.exec(athleteId);
  if (!match) return null;
  const sport = match[1] as SportId;
  if (!(SPORT_IDS as readonly string[]).includes(sport)) return null;
  return findSynthetic(sport, athleteId)?.name ?? null;
}

export function formatRecipientNames(recipients: readonly ContextualMessageRecipient[]): string {
  const names = recipients.map((r) => r.name.trim()).filter(Boolean);
  if (names.length === 0) return "";
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}

export function contextualMessageToFeedRow(message: ContextualMessage): CompetitionFeedRow {
  const targets = formatRecipientNames(message.recipients);
  const title = targets
    ? `${message.senderName} → ${targets}: “${message.body}”`
    : `${message.senderName}: “${message.body}”`;
  const gained =
    typeof message.context.fromPlace === "number" &&
    typeof message.context.toPlace === "number" &&
    message.context.fromPlace > message.context.toPlace
      ? message.context.fromPlace - message.context.toPlace
      : 0;
  const detail =
    gained > 0
      ? `After gaining ${gained} ${gained === 1 ? "position" : "positions"}`
      : message.triggerType === "overtake"
        ? "After an overtake"
        : "Field message";
  return {
    id: `msg:${message.id}`,
    at: message.createdAt,
    simulated: false,
    actorId: message.senderAthleteId,
    actorName: message.senderName,
    avatarUrl: message.senderAvatarUrl,
    title,
    detail,
    movement: false,
    message,
  };
}

/** Merge persisted contextual messages chronologically (newest first) with activity feed rows. */
export function mergeContextualMessagesIntoFeed(
  activityRows: readonly CompetitionFeedRow[],
  messages: readonly ContextualMessage[],
): CompetitionFeedRow[] {
  if (messages.length === 0) return [...activityRows];
  const merged = [...activityRows, ...messages.map(contextualMessageToFeedRow)];
  return merged.sort((a, b) => {
    const diff = Date.parse(b.at) - Date.parse(a.at);
    if (Number.isFinite(diff) && diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });
}
