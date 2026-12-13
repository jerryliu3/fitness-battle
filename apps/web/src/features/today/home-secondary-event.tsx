"use client";

import Link from "next/link";
import {
  APP_ICON_PATHS,
  competeNow,
  homeSecondaryEvent,
  webProductPath,
  type CompeteState,
  type HomeDeckCard,
} from "@fitness-battle/shared";
import { AppText, Section } from "@/ui/section";

export function HomeSecondaryEvent({
  state,
  visibleCards,
}: {
  state: CompeteState;
  visibleCards: readonly HomeDeckCard[] | null;
}) {
  const event = homeSecondaryEvent(state, visibleCards, competeNow(state));
  if (!event) return null;

  return (
    <Section title="Your events">
      <Link
        href={webProductPath(event.href)}
        className="home-secondary-event-row"
        aria-label={`${event.title}, ${event.detail}. ${event.ctaLabel}`}
      >
        <span className="home-secondary-event-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path d={APP_ICON_PATHS.compete} />
          </svg>
        </span>
        <span className="home-secondary-event-copy">
          <AppText role="row">{event.title}</AppText>
          <AppText role="caption" secondary>
            {event.detail}
          </AppText>
        </span>
        <span className="home-secondary-event-cta">
          <AppText role="label">{event.ctaLabel}</AppText>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={APP_ICON_PATHS.chevron} />
          </svg>
        </span>
      </Link>
    </Section>
  );
}
