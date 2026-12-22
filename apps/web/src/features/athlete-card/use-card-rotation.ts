"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from "react";
import { dragPose, nearestPose, pointerPose, REST_POSE, type CardPose } from "./card-optics";
import { useCardPose } from "./use-card-pose";

const IDLE_RESET_MS = 8_000;
const REST_DRIFT_DEG = 2;

function poseDrift(pose: CardPose, rest: CardPose) {
  return Math.abs(pose.x - rest.x) + Math.abs(pose.y - rest.y);
}

export function useCardRotation(disabled: boolean) {
  const [inspecting, setInspecting] = useState(false);
  const pose = useCardPose(disabled);
  const { stage, moveTo, dragTo, backVisible, getTarget, getCurrent } = pose;
  const drag = useRef<{ id: number; element: HTMLDivElement; x: number; y: number; start: CardPose; moved: boolean } | null>(null);
  const stopDrag = useCallback(() => {
    const active = drag.current;
    drag.current = null;
    if (!active) return;
    stage.current?.removeAttribute("data-dragging");
    if (active.element.hasPointerCapture(active.id)) active.element.releasePointerCapture(active.id);
  }, [stage]);
  // Changing motion preferences or leaving the page must release capture.
  useEffect(() => stopDrag, [disabled, stopDrag]);

  const lastInteraction = useRef(Date.now());
  const bumpInteraction = useCallback(() => {
    lastInteraction.current = Date.now();
  }, []);

  const reset = useCallback(() => {
    stopDrag();
    setInspecting(false);
    moveTo(nearestPose(getCurrent(), disabled ? { x: 0, y: 0 } : REST_POSE), disabled);
    bumpInteraction();
  }, [bumpInteraction, disabled, getCurrent, moveTo, stopDrag]);

  useEffect(() => {
    if (disabled || !inspecting) return;
    const rest = disabled ? { x: 0, y: 0 } : REST_POSE;
    const tick = setInterval(() => {
      if (drag.current) return;
      if (Date.now() - lastInteraction.current < IDLE_RESET_MS) return;
      if (poseDrift(getCurrent(), rest) <= REST_DRIFT_DEG) return;
      reset();
    }, 500);
    return () => clearInterval(tick);
  }, [disabled, getCurrent, inspecting, reset]);

  const flip = () => {
    stopDrag();
    setInspecting(true);
    const current = getTarget();
    const front = Math.cos(current.x * Math.PI / 180) * Math.cos(current.y * Math.PI / 180) >= 0;
    moveTo(nearestPose(current, { x: 0, y: front ? 180 : 0 }), disabled);
    bumpInteraction();
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || event.isPrimary === false || drag.current) return;
    if (
      event.target instanceof Element &&
      event.target.closest("button, input, textarea, select, a, [contenteditable='true']")
    ) {
      return;
    }
    event.preventDefault();
    bumpInteraction();
    // Hosts with their own swipe (folio page turn, etc.) must not also claim this.
    event.stopPropagation();
    if (event.pointerType === "mouse") {
      event.currentTarget.focus({ preventScroll: true });
    }
    moveTo(getCurrent(), true);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, element: event.currentTarget, x: event.clientX, y: event.clientY, start: getCurrent(), moved: false };
    stage.current?.setAttribute("data-dragging", "true");
  };
  const onDragStart = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    bumpInteraction();
    const active = drag.current;
    if (active) {
      if (active.id !== event.pointerId) return;
      const dx = event.clientX - active.x;
      const dy = event.clientY - active.y;
      if (!active.moved && Math.hypot(dx, dy) < 3) return;
      if (!active.moved) { active.moved = true; setInspecting(true); }
      dragTo(dragPose(active.start, dx, dy));
    } else if (!inspecting && event.pointerType === "mouse") {
      const rect = event.currentTarget.getBoundingClientRect();
      moveTo(nearestPose(getCurrent(), pointerPose((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)));
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    bumpInteraction();
    if (event.key === "Home" || event.key === "Escape") { event.preventDefault(); event.stopPropagation(); reset(); return; }
    if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); flip(); return; }
    if (disabled) return;
    const step = event.shiftKey ? 45 : 15;
    const current = getTarget();
    const changes: Record<string, CardPose> = {
      ArrowLeft: { x: current.x, y: current.y - step }, ArrowRight: { x: current.x, y: current.y + step },
      ArrowUp: { x: current.x - step, y: current.y }, ArrowDown: { x: current.x + step, y: current.y },
    };
    if (!changes[event.key]) return;
    event.preventDefault();
    event.stopPropagation();
    setInspecting(true);
    moveTo(changes[event.key]!);
  };
  return {
    stage, reset, flip, backVisible,
    // Captured moves bubble to the stage; handling them on both nodes doubles work.
    cardHandlers: { onPointerDown, onDragStart, onKeyDown, onLostPointerCapture: stopDrag },
    stageHandlers: {
      onPointerMove,
      onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
        bumpInteraction();
        if (drag.current?.id === event.pointerId) stopDrag();
      },
      onPointerLeave: () => { if (!disabled && !drag.current && !inspecting) pose.reset(); },
      onPointerCancel: () => { stopDrag(); if (!disabled) reset(); },
    },
  };
}