import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  FileBarChart,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Phone,
  QrCode,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  User,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IncomingCallWatcher } from "@/components/calling/IncomingCallWatcher";
import { LanguageSwitcher, ThemeToggle } from "@/components/common/CommonControls";
import { env } from "@/lib/env";
import { getSupabaseClient } from "@/services/supabase/client";
import { useAuthStore } from "@/stores/authStore";
import { cn } from "@/utils/cn";

function LogoutConfirmDialog({
  open,
  loading,
  logoutLabel,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  loading: boolean;
  logoutLabel: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !loading) onOpenChange(false); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirm Logout</DialogTitle>
          <DialogDescription>
            Are you sure you want to log out of your NestDoor account? You will need to sign in again to manage your properties and receive visitor alerts.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" disabled={loading} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={loading} onClick={onConfirm}>
            <LogOut className="h-4 w-4" />
            {loading ? "Logging out..." : logoutLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DashboardLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, profile, isAdmin, signOut } = useAuthStore();
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const { data: unreadCount = 0 } = useQuery({
    queryKey: ["unread-notifications-count", user?.id],
    enabled: Boolean(user?.id),
    refetchInterval: 30_000,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { count, error } = await supabase
        .from("notifications")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user!.id)
        .eq("is_read", false);
      if (error) throw error;
      return count ?? 0;
    },
  });

  useEffect(() => {
    if (!user?.id) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`notifications-badge-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["unread-notifications-count", user.id] });
          queryClient.invalidateQueries({ queryKey: ["notifications", user.id] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, user?.id]);

  const badgeLabel = unreadCount > 99 ? "99+" : String(unreadCount);

  const navItems = [
    { to: "/dashboard", label: t("dashboard.overview"), icon: LayoutDashboard, end: true },
    { to: "/dashboard/properties", label: t("dashboard.properties"), icon: Building2 },
    { to: "/dashboard/qr", label: t("dashboard.qrCodes"), icon: QrCode },
    { to: "/dashboard/members", label: t("dashboard.members"), icon: Users },
    { to: "/dashboard/visitors", label: t("dashboard.visitors"), icon: History },
    { to: "/dashboard/messages", label: t("dashboard.messages"), icon: MessageSquare },
    ...(env.enableAudioCalls || env.enableVideoCalls
      ? [{ to: "/dashboard/calls", label: t("dashboard.calls"), icon: Phone }]
      : []),
    { to: "/dashboard/deliveries", label: t("dashboard.deliveries"), icon: Package },
    { to: "/dashboard/notifications", label: t("dashboard.notifications"), icon: Bell, badge: unreadCount },
    { to: "/dashboard/reports", label: t("dashboard.reports"), icon: FileBarChart },
    { to: "/dashboard/usage", label: t("dashboard.usage"), icon: BarChart3 },
    { to: "/dashboard/devices", label: t("dashboard.devices"), icon: Smartphone },
    { to: "/dashboard/settings", label: t("dashboard.settings"), icon: Settings },
    { to: "/dashboard/profile", label: t("dashboard.profile"), icon: User },
    { to: "/dashboard/security", label: t("dashboard.security"), icon: Shield },
  ];

  const handleLogout = () => {
    setSidebarOpen(false);
    setLogoutConfirmOpen(true);
  };

  const confirmLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      setLogoutConfirmOpen(false);
      navigate("/login");
    } finally {
      setLoggingOut(false);
    }
  };

  const renderLinks = () => (
    <div className="flex flex-col gap-1 p-3">
      {navItems.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={() => setSidebarOpen(false)}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )
          }
        >
          <item.icon className="h-4 w-4 shrink-0" />
          <span className="flex-1">{item.label}</span>
          {"badge" in item && typeof item.badge === "number" && item.badge > 0 && (
            <Badge
              variant="destructive"
              className="ml-auto h-5 min-w-5 justify-center rounded-full px-1.5 text-[10px] font-bold"
            >
              {badgeLabel}
            </Badge>
          )}
        </NavLink>
      ))}
      {isAdmin && (
        <NavLink
          to="/admin"
          onClick={() => setSidebarOpen(false)}
          className="mt-2 flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-700 dark:text-amber-300"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{t("dashboard.admin")}</span>
        </NavLink>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-muted/20">
      <aside className="hidden w-64 shrink-0 border-r bg-background lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="flex h-16 shrink-0 items-center gap-2 border-b px-5 font-bold text-primary">
          <QrCode className="h-5 w-5" />
          <Link to="/">NestDoor</Link>
        </div>
        <div className="flex-1 overflow-y-auto">{renderLinks()}</div>
        <div className="border-t p-3">
          <Button variant="ghost" className="w-full justify-start text-destructive" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            {t("nav.logout")}
          </Button>
        </div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 flex w-72 flex-col bg-background shadow-xl">
            <div className="flex h-16 items-center justify-between border-b px-4">
              <span className="flex items-center gap-2 font-bold text-primary">
                <QrCode className="h-5 w-5" /> NestDoor
              </span>
              <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(false)}>
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderLinks()}</div>
            <div className="border-t p-3">
              <Button variant="ghost" className="w-full justify-start text-destructive" onClick={handleLogout}>
                <LogOut className="h-4 w-4" />
                {t("nav.logout")}
              </Button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <span className="text-sm font-medium text-muted-foreground">
              {profile?.full_name || "Homeowner"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <ThemeToggle />
            <Button asChild variant="outline" size="sm" className="relative">
              <Link
                to="/dashboard/notifications"
                aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground">
                    {badgeLabel}
                  </span>
                )}
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              aria-label={t("nav.logout")}
              title={t("nav.logout")}
              className="text-destructive hover:text-destructive"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t("nav.logout")}</span>
            </Button>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-3 sm:p-4 md:p-6">
          <Outlet />
        </main>
      </div>

      <IncomingCallWatcher />

      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        loading={loggingOut}
        logoutLabel={t("nav.logout")}
        onOpenChange={setLogoutConfirmOpen}
        onConfirm={confirmLogout}
      />
    </div>
  );
}

export function AdminLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { signOut } = useAuthStore();
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = () => {
    setLogoutConfirmOpen(true);
  };

  const confirmLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      setLogoutConfirmOpen(false);
      navigate("/login");
    } finally {
      setLoggingOut(false);
    }
  };

  const adminLinks = [
    { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/admin/users", label: "Users", icon: Users },
    { to: "/admin/properties", label: "Properties", icon: Building2 },
    { to: "/admin/qr-codes", label: "QR Codes", icon: QrCode },
    { to: "/admin/abuse", label: "Abuse Reports", icon: ShieldAlert },
    { to: "/admin/usage", label: "Usage Limits", icon: BarChart3 },
    { to: "/admin/storage", label: "Storage & Cleanup", icon: Activity },
    { to: "/admin/settings", label: "System Settings", icon: Settings },
    { to: "/admin/announcements", label: "Announcements", icon: Bell },
    { to: "/admin/audit-logs", label: "Audit Logs", icon: History },
    { to: "/admin/system-health", label: "System Health", icon: Shield },
  ];

  return (
    <div className="flex min-h-screen bg-muted/20">
      <aside className="hidden w-64 shrink-0 border-r bg-background lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="flex h-16 shrink-0 items-center justify-between border-b px-5">
          <span className="font-bold text-amber-600 dark:text-amber-400">NestDoor Admin</span>
          <Link to="/dashboard" className="text-xs text-primary underline">
            Exit
          </Link>
        </div>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          {adminLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )
              }
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t p-3">
          <Button variant="ghost" className="w-full justify-start text-destructive" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            {t("nav.logout")}
          </Button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <span className="font-semibold lg:hidden">NestDoor Admin</span>
            <Link to="/dashboard" className="text-xs text-primary underline lg:hidden">
              Back to Dashboard
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <ThemeToggle />
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              aria-label={t("nav.logout")}
              title={t("nav.logout")}
              className="text-destructive hover:text-destructive"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t("nav.logout")}</span>
            </Button>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-3 sm:p-4 md:p-6">
          <Outlet />
        </main>
      </div>

      <IncomingCallWatcher />

      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        loading={loggingOut}
        logoutLabel={t("nav.logout")}
        onOpenChange={setLogoutConfirmOpen}
        onConfirm={confirmLogout}
      />
    </div>
  );
}
