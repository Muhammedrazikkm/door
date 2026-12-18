import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuthStore } from "@/stores/authStore";
import { isSupabaseConfigured } from "@/lib/env";
import { AlertTriangle } from "lucide-react";

export function SetupRequiredNotice() {
  return (
    <div className="mx-auto my-12 max-w-lg rounded-xl border border-amber-300 bg-amber-50 p-6 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
      <div className="flex items-center gap-3">
        <AlertTriangle className="h-6 w-6 text-amber-600" />
        <h2 className="text-lg font-semibold">Supabase Configuration Required</h2>
      </div>
      <p className="mt-2 text-sm">
        Set <code className="rounded bg-black/10 px-1">VITE_SUPABASE_URL</code> and{" "}
        <code className="rounded bg-black/10 px-1">VITE_SUPABASE_PUBLISHABLE_KEY</code> in your environment
        variables to connect authentication, realtime messaging, and database storage.
      </p>
    </div>
  );
}

export function ProtectedRoute() {
  const { user, profile, initialized, loading } = useAuthStore();
  const location = useLocation();

  if (!isSupabaseConfigured) {
    return <SetupRequiredNotice />;
  }

  if (!initialized || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user || profile?.is_anonymous) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (profile?.is_suspended) {
    return (
      <div className="mx-auto my-16 max-w-md rounded-xl border border-destructive p-6 text-center">
        <h1 className="text-xl font-bold text-destructive">Account Suspended</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {profile.suspension_reason || "Your account has been suspended by a platform administrator."}
        </p>
      </div>
    );
  }

  return <Outlet />;
}

export function AdminRoute() {
  const { user, isAdmin, initialized, loading } = useAuthStore();

  if (!isSupabaseConfigured) {
    return <SetupRequiredNotice />;
  }

  if (!initialized || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  return <Outlet />;
}
