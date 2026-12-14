"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { APP_ICON_PATHS } from "@fitness-battle/shared";
import { playCue } from "@/lib/haptics";
import { AppText } from "./section";
import "./focus-segments.css";

export type FocusSegmentOption<T extends string> = {
  value: T;
  label: string;
  icon?: keyof typeof APP_ICON_PATHS;
  accessibilityLabel?: string;
};

export function FocusSegments<T extends string>({
  label,
  options,
  value,
  onChange,
  compact = false,
  className = "",
}: {
  label: string;
  options: readonly FocusSegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const track = trackRef.current;
    const activeIndex = Math.max(0, options.findIndex((o) => o.value === value));
    const tab = tabRefs.current[activeIndex];
    if (!track || !tab || !tab.offsetWidth) {
      setThumb(null);
      return;
    }
    setThumb({ left: tab.offsetLeft, width: tab.offsetWidth });
  }, [value, options, compact]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!options.length) return;
    const currentIndex = Math.max(0, options.findIndex((o) => o.value === value));
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % options.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + options.length) % options.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = options.length - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const target = options[nextIndex];
    if (!target) return;
    if (target.value !== value) {
      void playCue("selection");
      onChange(target.value);
    }
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={`focus-segments${compact ? " is-compact" : ""}${thumb ? " has-thumb" : ""}${className ? ` ${className}` : ""}`}
    >
      {thumb ? (
        <span
          aria-hidden="true"
          className="focus-segments-thumb"
          style={{ left: thumb.left, width: thumb.width }}
        />
      ) : null}
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            tabIndex={selected ? 0 : -1}
            aria-selected={selected}
            aria-label={option.accessibilityLabel ?? option.label}
            onClick={() => {
              if (selected) return;
              void playCue("selection");
              onChange(option.value);
            }}
          >
            {option.icon ? (
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                <path d={APP_ICON_PATHS[option.icon]} />
              </svg>
            ) : null}
            <AppText role="label">{option.label}</AppText>
          </button>
        );
      })}
    </div>
  );
}
