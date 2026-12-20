import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

const SheetHeight = createContext({ minimum: 0, setMinimum: (_height: number) => {} });

/** Map chrome anchors to the collapsed sheet, independent of its current stop. */
export function CompetitionSheetHeight({ children }: { children: ReactNode }) {
  const [minimum, setMinimum] = useState(0);
  const value = useMemo(() => ({ minimum, setMinimum }), [minimum]);
  return <SheetHeight.Provider value={value}>{children}</SheetHeight.Provider>;
}
export const useCompetitionSheetHeight = () => useContext(SheetHeight);
