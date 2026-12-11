import { getAppColors, type AppColors } from "./appearance";

export type ParticipantEmphasisRole = "primary" | "comparison";

export interface ParticipantEmphasis {
  /** Primary (brand gold) iff this participant is the single selected subject; comparison (brand silver) otherwise. */
  role: ParticipantEmphasisRole;
  isSelected: boolean;
  isSelf: boolean;
  color: string;
  strokeRole: "participantPrimary" | "participantComparison";
}

/**
 * Universal competitive color contract:
 * Within a comparable participant set, gold identifies the single selected/primary subject;
 * silver identifies every other subject. Neither authentication identity nor rank is a color input.
 */
export function resolveParticipantEmphasis(
  participantId: string | null | undefined,
  selectedId: string | null | undefined,
  options?: {
    signedInId?: string | null;
    colors?: Pick<AppColors, "participantPrimary" | "participantComparison">;
  },
): ParticipantEmphasis {
  const palette = options?.colors ?? getAppColors("light");
  const isSelected =
    participantId != null &&
    selectedId != null &&
    participantId === selectedId;
  const isSelf =
    participantId != null &&
    options?.signedInId != null &&
    participantId === options.signedInId;
  return {
    role: isSelected ? "primary" : "comparison",
    isSelected,
    isSelf,
    color: isSelected ? palette.participantPrimary : palette.participantComparison,
    strokeRole: isSelected ? "participantPrimary" : "participantComparison",
  };
}

/**
 * Approved default focus policy:
 * - Preserve an existing explicit selection while the participant remains in the field (even across rank changes/overtakes).
 * - Default to signed-in athlete when participating; otherwise default to the stable leader when spectating.
 */
export function resolveDefaultFocusId(params: {
  participantIds: readonly string[];
  signedInId?: string | null;
  currentSelectedId?: string | null;
  leaderId?: string | null;
}): string | null {
  const { participantIds, signedInId, currentSelectedId, leaderId } = params;
  if (participantIds.length === 0) return null;
  if (currentSelectedId != null && participantIds.includes(currentSelectedId)) {
    return currentSelectedId;
  }
  if (signedInId != null && participantIds.includes(signedInId)) {
    return signedInId;
  }
  if (leaderId != null && participantIds.includes(leaderId)) {
    return leaderId;
  }
  return participantIds[0] ?? null;
}

/**
 * Gallery snapshot policy:
 * No interactive participant focus on gallery cards; every participant renders silver,
 * while signed-in identity is conveyed only via an explicit label/cue.
 */
export function resolveGallerySnapshotEmphasis(
  participantId: string | null | undefined,
  signedInId: string | null | undefined,
  colors?: Pick<AppColors, "participantPrimary" | "participantComparison">,
): ParticipantEmphasis {
  return resolveParticipantEmphasis(participantId, null, { signedInId, colors });
}
