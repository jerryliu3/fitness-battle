"use client";

import { useId } from "react";
import { typographyStyle } from "@/ui/section";

const circumference = 2 * Math.PI * 94;

/** Liquid-filled energy orb for hold-to-advance overtake replay (web parity with native). */
export function EnergyCoreOrb({
  fraction,
  label,
  caption,
  size = 196,
  accessibilityLabel,
}: {
  fraction: number;
  label: string;
  caption: string;
  size?: number;
  accessibilityLabel?: string;
}) {
  const id = useId().replace(/:/g, "");
  const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const y = 198 - 172 * clamped;
  const wave = 0;

  return (
    <div
      aria-label={accessibilityLabel ?? `${label} ${caption}`}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        position: "relative",
        display: "grid",
        placeItems: "center",
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 224 224"
        aria-hidden
        style={{ position: "absolute", inset: 0 }}
      >
        <defs>
          <linearGradient id={`${id}fill`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0" stopColor="#dca21c" />
            <stop offset=".45" stopColor="#ffe178" />
            <stop offset="1" stopColor="#fffdf0" />
          </linearGradient>
          <clipPath id={`${id}clip`}>
            <circle cx="112" cy="112" r="82" />
          </clipPath>
        </defs>
        <circle cx="112" cy="112" r="94" fill="none" stroke="var(--line)" strokeWidth="6" />
        <circle
          cx="112"
          cy="112"
          r="94"
          fill="none"
          stroke="var(--app-action-primary, var(--tennis))"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - clamped)}
          transform="rotate(-90 112 112)"
          style={{ opacity: clamped > 0 ? 1 : 0 }}
        />
        <circle cx="112" cy="112" r="82" fill="var(--card, var(--app-surface-card))" />
        <path
          clipPath={`url(#${id}clip)`}
          fill={`url(#${id}fill)`}
          d={`M26 ${y} C55 ${y - 5 + wave} 82 ${y + 5 + wave} 112 ${y} S169 ${y - 5 - wave} 198 ${y} V200 H26 Z`}
        />
      </svg>
      <div
        style={{
          width: Math.round(size * 0.72),
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 2,
          pointerEvents: "none",
        }}
      >
        <span style={{ ...typographyStyle(size < 130 ? "label" : "metric"), fontVariantNumeric: "tabular-nums" }}>
          {label}
        </span>
        <span style={{ ...typographyStyle(size < 130 ? "nav" : "caption"), color: "var(--muted)" }}>{caption}</span>
      </div>
    </div>
  );
}