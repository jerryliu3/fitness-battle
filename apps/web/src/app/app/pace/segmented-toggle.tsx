"use client";

import { useLayoutEffect, useRef, useState } from "react";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  disabled?: boolean;
  muted?: boolean;
  title?: string;
};

type SegmentedToggleProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  variant?: "light" | "dark";
  className?: string;
  onMutedInteract?: () => void;
  onMouseLeave?: () => void;
  children?: React.ReactNode;
};

export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  variant = "light",
  className = "",
  onMutedInteract,
  onMouseLeave,
  children,
}: SegmentedToggleProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const activeBtn = btnRefs.current[value];
      if (!activeBtn) {
        setPill(null);
        return;
      }
      setPill({ left: activeBtn.offsetLeft, width: activeBtn.offsetWidth });
    };
    measure();
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value, options]);

  return (
    <div
      ref={containerRef}
      className={`ovt-seg ${variant === "dark" ? "is-dark" : ""} ${className}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
      onMouseLeave={onMouseLeave}
    >
      {pill && (
        <span
          className="ovt-seg-pill"
          aria-hidden="true"
          style={{ width: pill.width, transform: `translateX(${pill.left}px)` }}
        />
      )}
      {options.map(opt => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={node => {
              btnRefs.current[opt.value] = node;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-disabled={opt.muted || opt.disabled || undefined}
            disabled={opt.disabled}
            title={opt.title}
            className={`${isActive ? "on" : ""} ${opt.muted ? "is-muted" : ""}`.trim()}
            onMouseEnter={() => {
              if (opt.muted) onMutedInteract?.();
            }}
            onClick={() => {
              if (opt.muted) {
                onMutedInteract?.();
                return;
              }
              if (opt.disabled) return;
              onChange(opt.value);
            }}
          >
            {opt.label}
          </button>
        );
      })}
      {children}
    </div>
  );
}
