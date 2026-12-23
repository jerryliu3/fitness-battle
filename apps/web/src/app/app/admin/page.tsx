import { AdminShell } from "@/features/you/admin-shell";
import { AdminOverview } from "@/features/you/admin-overview";

export default function AdminPage() {
  return <AdminShell title="Overview"><AdminOverview /></AdminShell>;
}
