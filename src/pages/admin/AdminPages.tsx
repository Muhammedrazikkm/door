import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Bell, Building2, HardDrive, QrCode, ShieldAlert, Users } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { env } from "@/lib/env";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/dialog";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { toast } from "@/stores/toastStore";
import { formatBytes } from "@/utils/format";

export function AdminOverviewPage() {
  const { data: stats, isLoading } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc("admin_get_platform_stats");
      if (error) throw error;
      return data as Record<string, number>;
    },
  });

  return (
    <div className="space-y-6">
      <PageMeta title="Admin Overview" noIndex />
      <div>
        <h1 className="text-2xl font-bold">Platform Administration</h1>
        <p className="text-sm text-muted-foreground">
          Privacy-preserving aggregate metrics. Administrators do not have unrestricted access to private visitor messages or media.
        </p>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading statistics...</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Total Users", value: stats?.total_users ?? 0, icon: Users },
            { label: "Suspended Users", value: stats?.suspended_users ?? 0, icon: Users },
            { label: "Active Properties", value: stats?.total_properties ?? 0, icon: Building2 },
            { label: "Active QR Codes", value: stats?.active_qr_codes ?? 0, icon: QrCode },
            { label: "Visitor Sessions", value: stats?.total_visitor_sessions ?? 0, icon: Activity },
            { label: "Doorbell Events", value: stats?.total_doorbell_events ?? 0, icon: Bell },
            { label: "Open Abuse Reports", value: stats?.open_abuse_reports ?? 0, icon: ShieldAlert },
            { label: "Est. Media Storage", value: formatBytes(stats?.estimated_storage_bytes ?? 0), icon: HardDrive },
          ].map((c) => (
            <Card key={c.label}>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs text-muted-foreground">{c.label}</p>
                  <p className="mt-1 text-2xl font-bold">{c.value}</p>
                </div>
                <c.icon className="h-5 w-5 text-primary" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminUsersPage() {
  const queryClient = useQueryClient();
  const { data: users = [] } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("profiles").select("*").eq("is_anonymous", false).order("created_at", { ascending: false }).limit(100);
      return data ?? [];
    },
  });

  const toggleSuspend = async (uid: string, currentlySuspended: boolean) => {
    const supabase = getSupabaseClient();
    await supabase.from("profiles").update({
      is_suspended: !currentlySuspended,
      suspension_reason: !currentlySuspended ? "Suspended by platform administrator" : null,
      suspended_at: !currentlySuspended ? new Date().toISOString() : null,
    }).eq("id", uid);
    toast({ title: !currentlySuspended ? "User suspended" : "User reinstated" });
    queryClient.invalidateQueries({ queryKey: ["admin-users"] });
  };

  return (
    <div className="space-y-4">
      <PageMeta title="Admin – Users" noIndex />
      <h1 className="text-2xl font-bold">Registered Users</h1>
      <div className="space-y-2">
        {users.map((u: { id: string; full_name: string; email: string; is_suspended: boolean; created_at: string }) => (
          <Card key={u.id}>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div>
                <p className="font-semibold">{u.full_name}</p>
                <p className="text-xs text-muted-foreground">{u.email} • Joined {new Date(u.created_at).toLocaleDateString()}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={u.is_suspended ? "destructive" : "success"}>{u.is_suspended ? "Suspended" : "Active"}</Badge>
                <Button size="sm" variant="outline" onClick={() => toggleSuspend(u.id, u.is_suspended)}>
                  {u.is_suspended ? "Reinstate" : "Suspend"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AdminPropertiesPage() {
  const { data: props = [] } = useQuery({
    queryKey: ["admin-properties"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("properties").select("id, name, property_type, country, is_active, created_at").order("created_at", { ascending: false }).limit(100);
      return data ?? [];
    },
  });

  return (
    <div className="space-y-4">
      <PageMeta title="Admin – Properties" noIndex />
      <h1 className="text-2xl font-bold">Registered Properties</h1>
      <div className="space-y-2">
        {props.map((p: { id: string; name: string; property_type: string; country: string; is_active: boolean }) => (
          <Card key={p.id}>
            <CardContent className="flex items-center justify-between p-4 text-sm">
              <div>
                <p className="font-semibold">{p.name}</p>
                <p className="text-xs text-muted-foreground capitalize">{p.property_type} • {p.country}</p>
              </div>
              <Badge variant={p.is_active ? "success" : "secondary"}>{p.is_active ? "Active" : "Inactive"}</Badge>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AdminQrCodesPage() {
  const queryClient = useQueryClient();
  const { data: qrs = [] } = useQuery({
    queryKey: ["admin-qrs"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("qr_codes").select("id, public_id, label, is_active, scan_count").order("created_at", { ascending: false }).limit(100);
      return data ?? [];
    },
  });

  const toggleQr = async (id: string, active: boolean) => {
    const supabase = getSupabaseClient();
    await supabase.from("qr_codes").update({ is_active: !active, disabled_reason: !active ? null : "Disabled by administrator" }).eq("id", id);
    queryClient.invalidateQueries({ queryKey: ["admin-qrs"] });
  };

  return (
    <div className="space-y-4">
      <PageMeta title="Admin – QR Codes" noIndex />
      <h1 className="text-2xl font-bold">QR Code Moderation</h1>
      <div className="space-y-2">
        {qrs.map((q: { id: string; public_id: string; label: string; is_active: boolean; scan_count: number }) => (
          <Card key={q.id}>
            <CardContent className="flex items-center justify-between p-4 text-sm">
              <div>
                <p className="font-semibold">{q.label} <code className="text-xs text-muted-foreground">({q.public_id})</code></p>
                <p className="text-xs text-muted-foreground">{q.scan_count} scans</p>
              </div>
              <Button size="sm" variant={q.is_active ? "destructive" : "outline"} onClick={() => toggleQr(q.id, q.is_active)}>
                {q.is_active ? "Disable QR" : "Re-enable"}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AdminAbusePage() {
  const queryClient = useQueryClient();
  const { data: reports = [] } = useQuery({
    queryKey: ["admin-abuse"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("abuse_reports").select("*").order("created_at", { ascending: false }).limit(100);
      return data ?? [];
    },
  });

  const { data: contactMsgs = [] } = useQuery({
    queryKey: ["admin-contact-messages"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(100);
      return data ?? [];
    },
  });

  const resolveReport = async (id: string, status: "resolved" | "dismissed") => {
    const supabase = getSupabaseClient();
    await supabase.from("abuse_reports").update({ status, reviewed_at: new Date().toISOString() }).eq("id", id);
    queryClient.invalidateQueries({ queryKey: ["admin-abuse"] });
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Admin – Abuse & Contact" noIndex />
      <h1 className="text-2xl font-bold">Abuse Reports</h1>
      <div className="space-y-3">
        {reports.map((r: { id: string; category: string; description: string; status: string; created_at: string }) => (
          <Card key={r.id}>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div>
                <p className="font-semibold capitalize">{r.category.replace("_", " ")} <Badge variant="outline">{r.status}</Badge></p>
                <p className="text-xs text-muted-foreground">{r.description}</p>
              </div>
              {r.status === "open" && (
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => resolveReport(r.id, "resolved")}>Resolve</Button>
                  <Button size="sm" variant="outline" onClick={() => resolveReport(r.id, "dismissed")}>Dismiss</Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <h2 className="pt-4 text-xl font-bold">Contact Form Messages (nestmategroup@gmail.com)</h2>
      <div className="space-y-3">
        {contactMsgs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No contact submissions yet.</p>
        ) : (
          contactMsgs.map((m: { id: string; name: string; email: string; subject: string; message: string; created_at: string }) => (
            <Card key={m.id}>
              <CardContent className="space-y-1 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{m.subject}</p>
                  <span className="text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString()}</span>
                </div>
                <p className="text-xs text-primary">{m.name} ({m.email})</p>
                <p className="text-xs text-muted-foreground whitespace-pre-wrap">{m.message}</p>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

export function AdminSettingsAndStoragePage({ section }: { section: "usage" | "storage" | "settings" | "health" }) {
  const queryClient = useQueryClient();
  const [cleanupRunning, setCleanupRunning] = useState(false);

  const { data: sysLimits } = useQuery({
    queryKey: ["system-settings-limits"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("system_settings").select("*").eq("key", "limits").maybeSingle();
      return data;
    },
  });

  const { data: sysFeatures } = useQuery({
    queryKey: ["system-settings-features"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("system_settings").select("*").eq("key", "features").maybeSingle();
      return data;
    },
  });

  const toggleFeature = async (key: "enable_audio_calls" | "enable_video_calls", nextValue: boolean) => {
    const supabase = getSupabaseClient();
    const current = (sysFeatures?.value as Record<string, boolean>) ?? {};
    const updated = { ...current, [key]: nextValue };
    const { error } = await supabase
      .from("system_settings")
      .upsert({
        key: "features",
        value: updated,
        description: "Platform-wide live audio/video call feature toggles",
      });
    if (error) {
      toast({ title: "Failed to update feature flag", description: error.message, variant: "destructive" });
    } else {
      toast({ title: `Updated ${key} = ${String(nextValue)}`, variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["system-settings-features"] });
    }
  };

  const { data: policies = [] } = useQuery({
    queryKey: ["retention-policies"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("retention_policies").select("*").order("policy_key");
      return data ?? [];
    },
  });

  const triggerCleanup = async () => {
    setCleanupRunning(true);
    try {
      const supabase = getSupabaseClient();
      const { data: sess } = await supabase.auth.getSession();
      const res = await fetch(`${env.supabaseUrl}/functions/v1/cleanup-expired-data`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: env.supabaseKey,
          Authorization: `Bearer ${sess.session?.access_token}`,
        },
      });
      if (!res.ok) {
        const { error } = await supabase.rpc("cleanup_expired_data");
        if (error) throw error;
      }
      toast({ title: "Expired data cleanup completed", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["retention-policies"] });
    } catch (err) {
      toast({ title: "Cleanup failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setCleanupRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title={`Admin – ${section}`} noIndex />
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold capitalize">Platform {section}</h1>
        <Button onClick={triggerCleanup} disabled={cleanupRunning}>
          {cleanupRunning ? "Running Cleanup..." : "Run Manual Cleanup Now"}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Live Audio & Video Call Feature Flags</CardTitle>
          <CardDescription>
            Database flags in <code>system_settings.features</code> (note: frontend UI also checks{" "}
            <code>VITE_ENABLE_AUDIO_CALLS</code> and <code>VITE_ENABLE_VIDEO_CALLS</code>).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span>Database: Enable Live Audio Calls</span>
            <Switch
              checked={Boolean((sysFeatures?.value as Record<string, boolean> | undefined)?.enable_audio_calls)}
              onCheckedChange={(v) => toggleFeature("enable_audio_calls", v)}
            />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span>Database: Enable Live Video Calls</span>
            <Switch
              checked={Boolean((sysFeatures?.value as Record<string, boolean> | undefined)?.enable_video_calls)}
              onCheckedChange={(v) => toggleFeature("enable_video_calls", v)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Configured Free-Tier Limits</CardTitle>
          <CardDescription>Stored in `system_settings.limits`. Adjust based on your current Supabase Free or Pro plan quotas.</CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-xs">
            {JSON.stringify(sysLimits?.value ?? {}, null, 2)}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Data Retention Policies</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {policies.map((p: { id: string; policy_key: string; description: string; retention_days: number; last_run_at: string | null }) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
              <div>
                <p className="font-semibold">{p.policy_key} ({p.retention_days} days)</p>
                <p className="text-xs text-muted-foreground">{p.description}</p>
              </div>
              <span className="text-xs text-muted-foreground">
                Last run: {p.last_run_at ? new Date(p.last_run_at).toLocaleString() : "Never"}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export function AdminAnnouncementsPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const { data: list = [] } = useQuery({
    queryKey: ["admin-announcements"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("announcements").select("*").order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    await supabase.from("announcements").insert({ title, body });
    setTitle("");
    setBody("");
    queryClient.invalidateQueries({ queryKey: ["admin-announcements"] });
    toast({ title: "Announcement published", variant: "success" });
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Admin – Announcements" noIndex />
      <h1 className="text-2xl font-bold">Platform Announcements</h1>
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={createAnnouncement} className="space-y-3">
            <Input required placeholder="Announcement title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Textarea required placeholder="Announcement message..." value={body} onChange={(e) => setBody(e.target.value)} />
            <Button type="submit">Publish Announcement</Button>
          </form>
        </CardContent>
      </Card>
      <div className="space-y-2">
        {list.map((a: { id: string; title: string; body: string; is_active: boolean }) => (
          <Card key={a.id}>
            <CardContent className="p-4">
              <p className="font-semibold">{a.title}</p>
              <p className="text-xs text-muted-foreground">{a.body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AdminAuditLogsPage() {
  const { data: logs = [] } = useQuery({
    queryKey: ["admin-audit-logs"],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(100);
      return data ?? [];
    },
  });

  return (
    <div className="space-y-4">
      <PageMeta title="Admin – Audit Logs" noIndex />
      <h1 className="text-2xl font-bold">Administrative & Security Audit Logs</h1>
      <div className="space-y-2">
        {logs.map((l: { id: string; actor_role: string; action: string; target_table: string | null; created_at: string }) => (
          <Card key={l.id}>
            <CardContent className="flex items-center justify-between p-3 text-xs">
              <span><strong>{l.action}</strong> ({l.actor_role}) {l.target_table ? `• ${l.target_table}` : ""}</span>
              <span className="text-muted-foreground">{new Date(l.created_at).toLocaleString()}</span>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
