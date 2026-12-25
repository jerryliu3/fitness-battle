import type { AuthIntent } from "@fitness-battle/shared";
import { createContext, useCallback, useContext, useRef, type ReactNode } from "react";

type AuthIntentApi = {
  setPendingAuthIntent: (intent: AuthIntent) => void;
  peekAuthIntent: () => AuthIntent | null;
  consumeAuthIntent: () => AuthIntent | null;
};

const AuthIntentContext = createContext<AuthIntentApi | null>(null);

export function AuthIntentProvider({ children }: { children: ReactNode }) {
  const pending = useRef<AuthIntent | null>(null);
  const setPendingAuthIntent = useCallback((intent: AuthIntent) => {
    pending.current = intent;
  }, []);
  const peekAuthIntent = useCallback(() => pending.current, []);
  const consumeAuthIntent = useCallback(() => {
    const intent = pending.current;
    pending.current = null;
    return intent;
  }, []);
  return (
    <AuthIntentContext.Provider value={{ setPendingAuthIntent, peekAuthIntent, consumeAuthIntent }}>
      {children}
    </AuthIntentContext.Provider>
  );
}

export function useAuthIntent() {
  const ctx = useContext(AuthIntentContext);
  if (!ctx) throw new Error("useAuthIntent requires AuthIntentProvider");
  return ctx;
}