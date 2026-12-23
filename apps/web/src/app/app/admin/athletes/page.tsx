"use client";

import { AdminShell } from "@/features/you/admin-shell";
import { AdminAthletesWorkspace } from "@/features/you/admin-athletes-workspace";

export default function AdminAthletesPage() {
  return <AdminShell title="Athletes"><AdminAthletesWorkspace /></AdminShell>;
}
