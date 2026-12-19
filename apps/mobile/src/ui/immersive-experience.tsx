import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type HoldToken = symbol;

const ImmersiveExperienceContext = createContext<{
  hold: () => () => void;
  blocking: boolean;
} | null>(null);

export function ImmersiveExperienceProvider({ children }: { children: ReactNode }) {
  const [tokens, setTokens] = useState(() => new Set<HoldToken>());
  const hold = useCallback(() => {
    const token = Symbol("immersive-hold");
    setTokens((prev) => {
      if (prev.has(token)) return prev;
      const next = new Set(prev);
      next.add(token);
      return next;
    });
    return () => {
      setTokens((prev) => {
        if (!prev.has(token)) return prev;
        const next = new Set(prev);
        next.delete(token);
        return next;
      });
    };
  }, []);
  const value = useMemo(
    () => ({ hold, blocking: tokens.size > 0 }),
    [hold, tokens],
  );
  return (
    <ImmersiveExperienceContext.Provider value={value}>
      {children}
    </ImmersiveExperienceContext.Provider>
  );
}

/** Register a fullscreen product moment that should run before update prompts. */
export function useImmersiveExperienceHold(active: boolean): void {
  const ctx = useContext(ImmersiveExperienceContext);
  useLayoutEffect(() => {
    if (!active || !ctx) return;
    return ctx.hold();
  }, [active, ctx]);
}

export function useImmersiveExperienceBlocking(): boolean {
  return useContext(ImmersiveExperienceContext)?.blocking ?? false;
}