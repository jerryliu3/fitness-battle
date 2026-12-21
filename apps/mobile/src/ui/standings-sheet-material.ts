import { useAppTheme } from "../theme";

export function useStandingsSheetMaterial() {
  const dark = useAppTheme().mode === "dark";
  return {
    fallbackColor: dark ? "rgba(18, 22, 28, 0.52)" : "rgba(255, 255, 255, 0.72)",
    borderColor: dark ? "rgba(255, 255, 255, 0.18)" : "rgba(20, 43, 59, 0.10)",
  };
}
