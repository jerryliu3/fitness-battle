import type { ReactNode } from "react";
import { AdminWorkspaceLayout } from "@/features/you/admin-shell";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminWorkspaceLayout>{children}</AdminWorkspaceLayout>;
}
