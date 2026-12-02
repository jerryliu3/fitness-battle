"use client";
import { AppearanceProvider } from "@/theme/appearance-provider";

import { ThemeProvider } from "@/theme/theme-provider";
import type { ReactNode } from "react";
import { AuthProvider } from "./auth-context";
import { LaunchReveal } from "@/shell/launch-reveal";
import { PostHogTelemetryProvider } from "./posthog-provider";

export function Providers({
  initialTheme,
  initialAppearance,
  children,
}: {
  initialTheme: string | null;
  initialAppearance?: string | null;
  children: ReactNode;
}) {
  return (
    <ThemeProvider initialTheme={initialTheme}>
      <AppearanceProvider initialAppearance={initialAppearance}>
        <AuthProvider>
          <PostHogTelemetryProvider><LaunchReveal>{children}</LaunchReveal></PostHogTelemetryProvider>
        </AuthProvider>
      </AppearanceProvider>
    </ThemeProvider>
  );
}
