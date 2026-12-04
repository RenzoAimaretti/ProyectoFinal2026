"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useRequireAuth } from "@/components/ui/auth";
import { homePathForRole, isPathAllowedForRole } from "@/components/ui/nav";

function GuardLoading({ label }: { label: string }) {
  return (
    <div className="operate-world op-canvas flex min-h-screen items-center justify-center">
      <div className="flex items-center gap-2.5 text-sm text-ink-soft">
        <span className="op-nav-dot animate-pulse-soft" aria-hidden="true" />
        {label}
      </div>
    </div>
  );
}

/**
 * Route-level RBAC guard for every `/dashboard/**` page.
 * Holds rendering of `{children}` until auth resolves and confirms the current
 * role is allowed on `pathname`, preventing disallowed pages from mounting.
 */
export default function DashboardRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, ready } = useRequireAuth();

  const homePath = homePathForRole(user?.role);
  const allowed = isPathAllowedForRole(pathname, user?.role);

  useEffect(() => {
    if (!ready || !user) return;
    if (!allowed) router.replace(homePath);
  }, [ready, user, allowed, homePath, router]);

  if (!ready) return <GuardLoading label="Cargando sesión…" />;
  if (!user) return null;
  if (!allowed) return <GuardLoading label="Redirigiendo…" />;

  return <>{children}</>;
}
