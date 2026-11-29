import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BellRing,
  BookOpen,
  Building2,
  ChartNoAxesCombined,
  ClipboardList,
  ExternalLink,
  Flag,
  Gift,
  GraduationCap,
  Image as ImageIcon,
  LayoutDashboard,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  CalendarDays,
} from "lucide-react";

import { ConsoleShell, type ConsoleNavGroup } from "@/components/layout/console-shell";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/useAuth";
import { AdminCommandPalette } from "@/features/admin/admin-command-palette";
import { fetchPendingApplicationCount } from "@/features/tutor-application/admin/queries";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin | MatchMax" },
      { name: "description", content: "MatchMax admin console." },
      { name: "robots", content: "noindex, follow" },
    ],
  }),
  component: AdminLayout,
});

const ADMIN_TITLES: { prefix: string; title: string }[] = [
  { prefix: "/admin/tutors", title: "Manage tutors" },
  { prefix: "/admin/grades", title: "Grade review queue" },
  { prefix: "/admin/join-requests", title: "Tutor join requests" },
  { prefix: "/admin/cases", title: "Cases" },
  { prefix: "/admin/referrals", title: "Referrals & bounties" },
  { prefix: "/admin/materials", title: "Study materials" },
  { prefix: "/admin/reports", title: "Reports" },
  { prefix: "/admin/action-required", title: "Appoint Action" },
  { prefix: "/admin/trust-safety", title: "Trust & safety" },
  { prefix: "/admin/academy", title: "Academy calendar" },
  { prefix: "/admin/users", title: "Users" },
  { prefix: "/admin/organizations", title: "Organizations" },
  { prefix: "/admin/r2", title: "R2 images" },
  { prefix: "/admin/settings", title: "Settings" },
  { prefix: "/admin/analytics", title: "Analytics" },
];

function useAdminNavGroups(pendingJoinRequests: number | undefined): ConsoleNavGroup[] {
  return [
    {
      label: "Menu",
      items: [
        { label: "Overview", to: "/admin", icon: LayoutDashboard },
        { label: "Tutors", to: "/admin/tutors", icon: GraduationCap },
        {
          label: "Grade Review",
          to: "/admin/grades",
          icon: ShieldCheck,
        },
        {
          label: "Join Requests",
          to: "/admin/join-requests",
          icon: UserPlus,
          badge:
            pendingJoinRequests !== undefined && pendingJoinRequests > 0
              ? String(pendingJoinRequests)
              : undefined,
        },
        { label: "Cases", to: "/admin/cases", icon: ClipboardList },
        { label: "Analytics", to: "/admin/analytics", icon: ChartNoAxesCombined },
        { label: "Referrals", to: "/admin/referrals", icon: Gift },
        { label: "Study Materials", to: "/admin/materials", icon: BookOpen },
        { label: "Reports", to: "/admin/reports", icon: Flag },
        { label: "Appoint Action", to: "/admin/action-required", icon: BellRing },
        { label: "Trust & Safety", to: "/admin/trust-safety", icon: ShieldAlert },
        { label: "Academy Calendar", to: "/admin/academy", icon: CalendarDays },
      ],
    },
    {
      label: "Administration",
      items: [
        { label: "Users", to: "/admin/users", icon: Users },
        { label: "Organizations", to: "/admin/organizations", icon: Building2 },
        { label: "R2 Images", to: "/admin/r2", icon: ImageIcon },
        { label: "Settings", to: "/admin/settings", icon: Settings },
      ],
    },
  ];
}

function AdminLayout() {
  const { user, signOut, hasAnyRole, loading } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    if (!loading && !hasAnyRole(["admin", "super_admin"])) {
      navigate({ to: "/dashboard", replace: true });
    }
  }, [loading, hasAnyRole, navigate]);

  const title =
    ADMIN_TITLES.find((entry) => pathname.startsWith(entry.prefix))?.title ?? "Admin overview";

  const { data: pendingJoinRequests } = useQuery({
    queryKey: ["admin", "join-requests", "pending-count"],
    queryFn: fetchPendingApplicationCount,
    enabled: hasAnyRole(["admin", "super_admin"]),
    refetchInterval: 60_000,
  });

  const adminGroups = useAdminNavGroups(pendingJoinRequests);

  const accountName =
    user?.user_metadata.display_name?.trim() || user?.email?.split("@")[0] || "Admin";

  if (loading) return null;

  return (
    <div className="admin-scope flex h-screen flex-col overflow-hidden bg-background">
      <SiteHeader />
      <ConsoleShell
        className="min-h-0 flex-1"
        brandMark={<Logo className="h-5 w-auto" />}
        brandLabel="MatchMax Admin"
        groups={adminGroups}
        title={title}
        headerExtra={
          <>
            <AdminCommandPalette />
            <Button asChild variant="outline" size="sm">
              <Link to="/" target="_blank" rel="noreferrer">
                <ExternalLink className="mr-1.5 h-4 w-4" />
                View site
              </Link>
            </Button>
          </>
        }
        account={{
          name: accountName,
          email: user?.email ?? "",
          avatarUrl: (user?.user_metadata.avatar_url as string | undefined) ?? null,
        }}
        onSignOut={() => void signOut()}
      >
        <Outlet />
      </ConsoleShell>
    </div>
  );
}
