import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";

import { markBootRequest } from "../lib/launch-timing";

// Screen requests register while the app mounts underneath the launch cover.
// Once opened, the gate stays open: later refreshes never replay startup.
export const BootLoadingContext = createContext<((id: symbol, loading: boolean) => void) | null>(null);
export const BootOpenedContext = createContext(true);

export function useBootOpened() {
  return useContext(BootOpenedContext);
}

export function useBootLoading(loading: boolean, label = "screen-request") {
  const report = useContext(BootLoadingContext);
  const id = useRef(Symbol("boot request"));
  useLayoutEffect(() => {
    if (!report) return;
    const requestId = id.current;
    report(requestId, loading);
    if (loading) markBootRequest(label, true);
    return () => {
      report(requestId, false);
      if (loading) markBootRequest(label, false);
    };
  }, [report, loading, label]);
}

export function useBootRequests() {
  const [pending, setPending] = useState<Set<symbol>>(() => new Set());
  const report = useCallback((id: symbol, loading: boolean) => {
    setPending(previous => {
      if (previous.has(id) === loading) return previous;
      const next = new Set(previous);
      if (loading) next.add(id); else next.delete(id);
      return next;
    });
  }, []);
  return { pending: pending.size > 0, report };
}

/** Track the current image source, including native cache hits and errors. */
export function useBootImage(source: unknown, label = "image") {
  const [settled, setSettled] = useState<unknown>(null);
  useBootLoading(Boolean(source && settled !== source), label);
  return () => setSettled(source);
}
