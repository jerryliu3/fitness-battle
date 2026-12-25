import type { AuthIntent } from "@fitness-battle/shared";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

type AuthIntentApi = {
  intentVersion: number;
  setPendingAuthIntent: (intent: AuthIntent) => void;
  clearPendingAuthIntent: () => void;
  peekAuthIntent: () => AuthIntent | null;
  consumeAuthIntent: () => AuthIntent | null;
};

const AuthIntentContext = createContext<AuthIntentApi | null>(null);

export function AuthIntentProvider({ children }: { children: ReactNode }) {
  const pending = useRef<AuthIntent | null>(null);
  const [intentVersion, setIntentVersion] = useState(0);
  const setPendingAuthIntent = useCallback((intent: AuthIntent) => {
    pending.current = intent;
    setIntentVersion((v) => v + 1);
  }, []);
  const clearPendingAuthIntent = useCallback(() => {
    pending.current = null;
  }, []);
  const peekAuthIntent = useCallback(() => pending.current, []);
  const consumeAuthIntent = useCallback(() => {
    const intent = pending.current;
    pending.current = null;
    return intent;
  }, []);
  return (
    <AuthIntentContext.Provider
      value={{
        intentVersion,
        setPendingAuthIntent,
        clearPendingAuthIntent,
        peekAuthIntent,
        consumeAuthIntent,
      }}
    >
      {children}
    </AuthIntentContext.Provider>
  );
}

export function useAuthIntent() {
  const ctx = useContext(AuthIntentContext);
  if (!ctx) throw new Error("useAuthIntent requires AuthIntentProvider");
  return ctx;
}