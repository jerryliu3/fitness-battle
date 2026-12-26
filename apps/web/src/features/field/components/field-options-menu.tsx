"use client";
import { useEffect, useRef, useState } from "react";
import { APP_ICON_PATHS } from "@fitness-battle/shared";
import { colors as c } from "@/theme/app-colors";
import { playCue } from "@/lib/haptics";
import { typographyStyle } from "@/ui/section";

export function FieldOptionsMenu({
  skipDeadspots,
  onToggleSkipDeadspots,
  minimapVisible,
  onToggleMinimap,
}: {
  skipDeadspots: boolean;
  onToggleSkipDeadspots: () => void;
  minimapVisible?: boolean;
  onToggleMinimap?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="club-icon-button"
        aria-label="Course options"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path d={APP_ICON_PATHS.layers} />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Course options menu"
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            minWidth: 200,
            padding: 12,
            borderRadius: 14,
            background: c.card,
            border: `1px solid ${c.line}`,
            boxShadow: "0 10px 28px rgba(0, 0, 0, 0.16)",
            zIndex: 30,
          }}
        >
          {onToggleMinimap && (
            <label
              style={{
                ...typographyStyle("label"),
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                minHeight: 36,
                color: c.ink,
                cursor: "pointer",
              }}
            >
              <span>Course map</span>
              <input
                type="checkbox"
                role="switch"
                aria-label="Course map"
                checked={Boolean(minimapVisible)}
                onChange={() => {
                  void playCue("selection");
                  onToggleMinimap();
                }}
                style={{ width: 18, height: 18, accentColor: c.podiumGold, cursor: "pointer" }}
              />
            </label>
          )}
          <label
            style={{
              ...typographyStyle("label"),
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              minHeight: 36,
              color: c.ink,
              cursor: "pointer",
            }}
          >
            <span>Skip quiet time</span>
            <input
              type="checkbox"
              role="switch"
              aria-label="Skip quiet time"
              checked={skipDeadspots}
              onChange={() => {
                void playCue("selection");
                onToggleSkipDeadspots();
              }}
              style={{ width: 18, height: 18, accentColor: c.podiumGold, cursor: "pointer" }}
            />
          </label>
        </div>
      )}
    </div>
  );
}
