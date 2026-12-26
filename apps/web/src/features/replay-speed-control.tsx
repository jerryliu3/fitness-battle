"use client";

import { FLOATING_CORE_PLAYBACK_SPEEDS } from "@fitness-battle/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { typographyStyle } from "@/ui/section";

export function ReplaySpeedControl({
  speed,
  onSelect,
  fixedWidth = false,
  speeds = FLOATING_CORE_PLAYBACK_SPEEDS,
}: {
  speed: number;
  onSelect: (value: number) => void;
  fixedWidth?: boolean;
  speeds?: readonly number[];
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const label = `${speed}×`;
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: MouseEvent | TouchEvent) => {
      const target = event.target;
      if (target instanceof Node && rootRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("touchstart", dismiss);
    return () => {
      document.removeEventListener("mousedown", dismiss);
      document.removeEventListener("touchstart", dismiss);
    };
  }, [open]);
  const buttonStyle = useMemo(
    () => ({
      minHeight: 44,
      minWidth: fixedWidth ? 52 : undefined,
      width: fixedWidth ? 52 : undefined,
      paddingInline: fixedWidth ? 0 : 12,
      borderRadius: 999,
      border: "1px solid var(--line)",
      background: "color-mix(in srgb, var(--app-surface-card) 85%, transparent)",
      backdropFilter: "blur(16px)",
      font: "inherit",
      color: "var(--ink)",
      cursor: "pointer",
    }),
    [fixedWidth],
  );

  return (
    <div ref={rootRef} style={{ position: "relative" }}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Playback speed ${label}`}
        onClick={() => setOpen((value) => !value)}
        style={buttonStyle}
      >
        <span style={typographyStyle("label")}>{label}</span>
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label="Playback speed"
          style={{
            position: "absolute",
            bottom: "calc(100% + 8px)",
            left: 0,
            minWidth: 112,
            padding: 6,
            borderRadius: 16,
            border: "1px solid var(--line)",
            background: "var(--card)",
            boxShadow: "0 8px 32px color-mix(in srgb, var(--ink) 12%, transparent)",
            zIndex: 30,
          }}
        >
          {speeds.map((value) => (
            <button
              key={value}
              type="button"
              role="option"
              aria-selected={value === speed}
              onClick={() => {
                onSelect(value);
                setOpen(false);
              }}
              style={{
                display: "block",
                width: "100%",
                minHeight: 40,
                padding: "8px 12px",
                border: 0,
                borderRadius: 12,
                background: value === speed ? "var(--action-soft)" : "transparent",
                textAlign: "left",
                cursor: "pointer",
                ...typographyStyle("label"),
              }}
            >
              {value}×
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}