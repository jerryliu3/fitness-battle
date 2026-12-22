"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { APP_ICON_PATHS, webProductPath } from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { CompeteProvider, useCompete } from "@/components/compete-context";
import { isAdminEmail, normalizeAdminPath } from "@/lib/auth/admin-access";
import { buildLoginHref } from "@/lib/auth/login-redirect";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { UserAvatar } from "@/ui/user-avatar";
import "./admin-shell.css";

const NAV = [
  { href: "/app/admin", label: "Round lab (legacy)", icon: "time" },
  { href: "/app/admin/sandbox", label: "Sandbox", icon: "time" },
  { href: "/app/admin/routes", label: "Routes", icon: "distance" },
  { href: "/app/admin/waves", label: "Waves", icon: "layers" },
  { href: "/app/admin/special-events", label: "Special events", icon: "trophy" },
  { href: "/app/admin/athletes", label: "Athletes", icon: "layers" },
] as const;

function AdminIcon({ name }: { name: keyof typeof APP_ICON_PATHS }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d={APP_ICON_PATHS[name]} fill="currentColor" /></svg>;
}

function AdminSidebar({ path, name, email }: { path: string; name: string; email: string }) {
  const normalized = normalizeAdminPath(path);
  return (
    <aside className="admin-sidebar">
      <div className="admin-brand">
        <div className="admin-brand-mark"><img src="/brand/overtaek/mark-transparent.png" alt="" width={34} height={34} /></div>
        <div><AppText role="heading">Overtaek</AppText><AppText role="caption" secondary>Admin workspace</AppText></div>
      </div>
      <nav className="admin-navigation" aria-label="Admin sections">
        {NAV.map(item => {
          const active = normalized === item.href || (item.href !== "/app/admin" && normalized.startsWith(item.href + "/"));
          return <Link key={item.href} href={item.href} className="admin-nav-link" aria-current={active ? "page" : undefined}>
            <AdminIcon name={item.icon} /><AppText role="label">{item.label}</AppText>
          </Link>;
        })}
      </nav>
      <div className="admin-sidebar-footer">
        <div className="admin-account">
          <UserAvatar name={name} size={36} />
          <div className="admin-account-details"><AppText role="label">{name}</AppText><AppText role="caption" secondary>{email}</AppText></div>
        </div>
        <Link className="admin-nav-link admin-return" href={webProductPath("/today")}><AdminIcon name="home" /><AppText role="label">Return to app</AppText></Link>
      </div>
    </aside>
  );
}

function AdminRoundLabContent({ children }: { children: ReactNode }) {
  const { loadStatus, retryLoad } = useCompete();
  if (loadStatus === "loading") return <AdminShell title="Round lab"><AppParagraph role="status">Loading account…</AppParagraph></AdminShell>;
  if (loadStatus === "failed") return <AdminShell title="Round lab"><AppParagraph role="alert">Could not load your account.</AppParagraph><div><button className="fb-btn-line" onClick={retryLoad}>Retry account load</button></div></AdminShell>;
  return children;
}

/** Persistent layout boundary. Do not mount admin tools until auth and mode are checked. */
export function AdminWorkspaceLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname() ?? "/app/admin";
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading) {
      if (!user) router.replace(buildLoginHref(path));
      else if (!isAdminEmail(user.email)) router.replace(webProductPath("/today?denied=admin"));
    }
  }, [loading, user, router, path]);

  if (loading) return <div className="admin-auth-status"><AppParagraph role="status">Checking admin access…</AppParagraph></div>;
  if (!user || !isAdminEmail(user.email)) return null;

  const isRoundLab = normalizeAdminPath(path) === "/app/admin";
  return (
    <div className="admin-workspace">
      <a className="admin-skip-link" href="#admin-main">Skip to content</a>
      <AdminSidebar path={path} name={user.displayName || user.email} email={user.email} />
      <main className="admin-main" id="admin-main" tabIndex={-1}>
        {user.mode !== "supabase" ? (
          <AdminShell title="Admin access"><AppParagraph>Supabase mode is required for production route and wave tools.</AppParagraph></AdminShell>
        ) : isRoundLab ? (
          <CompeteProvider key={user.id} consumerExperience={false}><AdminRoundLabContent>{children}</AdminRoundLabContent></CompeteProvider>
        ) : children}
      </main>
    </div>
  );
}

export function AdminPageHeader({ title }: { title: string }) {
  return <header className="admin-page-header"><AppHeading level={1} role="display">{title}</AppHeading></header>;
}

/** Existing page-level wrapper; navigation and access checks belong to the route layout. */
export function AdminShell({ title, children }: { title: string; children: ReactNode }) {
  return <div className="admin-page"><AdminPageHeader title={title} /><div className="admin-page-content">{children}</div></div>;
}
