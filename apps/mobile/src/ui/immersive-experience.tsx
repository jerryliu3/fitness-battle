import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

type HoldToken = symbol;

const ImmersiveHoldContext = createContext<(() => () => void) | null>(null);
const ImmersiveBlockingContext = createContext(false);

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
  return (
    <ImmersiveHoldContext.Provider value={hold}>
      <ImmersiveBlockingContext.Provider value={tokens.size > 0}>
        {children}
      </ImmersiveBlockingContext.Provider>
    </ImmersiveHoldContext.Provider>
  );
}

/** Register a fullscreen product moment that should run before update prompts. */
export function useImmersiveExperienceHold(active: boolean): void {
  const hold = useContext(ImmersiveHoldContext);
  useLayoutEffect(() => {
    if (!active || !hold) return;
    return hold();
  }, [active, hold]);
}

export function useImmersiveExperienceBlocking(): boolean {
  return useContext(ImmersiveBlockingContext);
}