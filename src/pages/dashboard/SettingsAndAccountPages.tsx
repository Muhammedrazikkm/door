import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, HardDrive, Settings, Shield, Smartphone, Trash2, User } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { useAuthStore } from "@/stores/authStore";
import { APP_LIMITS, COMMON_TIMEZONES, COUNTRY_CODES, SUPPORTED_LANGUAGES } from "@/constants/limits";
import { env, isVapidConfigured } from "@/lib/env";
import type {
  AppLanguage,
  AvailabilityMode,
  CallRoutingMode,
  NotificationItem,
  NotificationPreferences,
  Property,
  PropertySettings,
  StorageUsage,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Badge, Progress } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Switch } from "@/components/ui/dialog";
import { EmptyState, PageMeta } from "@/components/common/ErrorBoundary";
import { toast } from "@/stores/toastStore";
import { formatBytes, formatRelativeTime } from "@/utils/format";
import { getUsageSeverity } from "@/utils/permissions";
import { Link, useNavigate } from "react-router-dom";

export function UsageLimitsPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [clearingKey, setClearingKey] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    scope: "media_only" | "all_visitor_data";
    propertyId?: string;
    propertyName?: string;
  } | null>(null);

  const { data: storageRows = [] } = useQuery({
    queryKey: ["storage-usage", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from("storage_usage")
        .select("*, properties(id, name, owner_id, is_archived)");
      return (data ?? []) as Array<
        StorageUsage & {
          properties?: { id: string; name: string; owner_id: string; is_archived: boolean } | null;
        }
      >;
    },
  });

  const { data: limitSetting } = useQuery({
    queryKey: ["system-limits-usage"],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("system_settings").select("value").eq("key", "limits").maybeSingle();
      return (data?.value as Record<string, number> | undefined) ?? null;
    },
  });

  const budget =
    Number(limitSetting?.max_storage_per_user_bytes) ||
    Number(limitSetting?.max_storage_per_property_bytes) ||
    APP_LIMITS.DEFAULT_USER_STORAGE_BYTES;

  const ownedRows = storageRows.filter((r) => r.properties?.owner_id === user?.id && !r.properties?.is_archived);
  const accountTotals = ownedRows.reduce(
    (acc, r) => ({
      estimated_bytes: acc.estimated_bytes + Number(r.estimated_bytes || 0),
      voice_bytes: acc.voice_bytes + Number(r.voice_bytes || 0),
      video_bytes: acc.video_bytes + Number(r.video_bytes || 0),
      photo_bytes: acc.photo_bytes + Number(r.photo_bytes || 0),
      file_count: acc.file_count + Number(r.file_count || 0),
    }),
    { estimated_bytes: 0, voice_bytes: 0, video_bytes: 0, photo_bytes: 0, file_count: 0 }
  );

  const accountPct = Math.min(100, Math.round((accountTotals.estimated_bytes / budget) * 100));
  const accountSeverity = getUsageSeverity(accountTotals.estimated_bytes, budget);

  const executeClearData = async (scope: "media_only" | "all_visitor_data", propertyId?: string) => {
    const opKey = `${scope}-${propertyId ?? "all"}`;
    setClearingKey(opKey);
    try {
      const supabase = getSupabaseClient();
      const { data: sess } = await supabase.auth.getSession();
      let deletedFilesCount = 0;
      let handledByEdge = false;

      try {
        const res = await fetch(`${env.supabaseUrl}/functions/v1/clear-user-data`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.supabaseKey,
            Authorization: `Bearer ${sess.session?.access_token}`,
          },
          body: JSON.stringify({ scope, propertyId }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          deletedFilesCount = Number(json.deletedStorageFiles ?? 0);
          handledByEdge = true;
        } else if (res.status !== 404 && res.status < 500) {
          throw new Error(json.error || "Failed to delete stored data");
        }
      } catch (edgeErr) {
        // If Edge Function isn't deployed yet or CORS blocks the request, fall back to direct Storage + RPC cleanup
        if (edgeErr instanceof Error && !/failed to fetch|networkerror|load failed/i.test(edgeErr.message)) {
          throw edgeErr;
        }
      }

      if (!handledByEdge) {
        let propsQuery = supabase.from("properties").select("id").eq("owner_id", user!.id);
        if (propertyId) propsQuery = propsQuery.eq("id", propertyId);
        const { data: ownedProps, error: propsErr } = await propsQuery;
        if (propsErr) throw new Error(propsErr.message);

        const propIds = (ownedProps ?? []).map((p: { id: string }) => p.id);
        if (propIds.length === 0) throw new Error("No matching owned properties found");

        const { data: mediaRows, error: mediaErr } = await supabase
          .from("media_attachments")
          .select("bucket_name, storage_path")
          .in("property_id", propIds)
          .neq("upload_status", "deleted");
        if (mediaErr) throw new Error(mediaErr.message);

        const byBucket = new Map<string, string[]>();
        for (const row of (mediaRows ?? []) as Array<{ bucket_name: string; storage_path: string }>) {
          const list = byBucket.get(row.bucket_name) ?? [];
          list.push(row.storage_path);
          byBucket.set(row.bucket_name, list);
        }
        for (const [bucket, paths] of byBucket.entries()) {
          for (let i = 0; i < paths.length; i += 100) {
            const batch = paths.slice(i, i + 100);
            const { error: rmErr } = await supabase.storage.from(bucket).remove(batch);
            if (!rmErr) deletedFilesCount += batch.length;
          }
        }

        const { error: rpcErr } = await supabase.rpc("clear_owner_data", {
          p_scope: scope,
          p_property_id: propertyId ?? null,
        });
        if (rpcErr) throw new Error(rpcErr.message);
      }

      toast({
        title: scope === "all_visitor_data" ? "Visitor data & media deleted" : "Media files deleted",
        description: `Removed ${deletedFilesCount} file(s) and freed storage quota.`,
        variant: "success",
      });
      setConfirmAction(null);
      queryClient.invalidateQueries({ queryKey: ["storage-usage"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
      queryClient.invalidateQueries({ queryKey: ["visitor-history"] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    } catch (err) {
      toast({
        title: "Cleanup failed",
        description: err instanceof Error ? err.message : "Could not delete stored data",
        variant: "destructive",
      });
    } finally {
      setClearingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Usage & Storage Limits" noIndex />
      <div>
        <h1 className="text-2xl font-bold">Account Storage & Usage Limits</h1>
        <p className="text-sm text-muted-foreground">
          Each user account includes {formatBytes(budget)} of visitor media storage. Uploaded photos, voice notes, and videos are automatically deleted after 7 days, while text chats and visitor logs are retained for 90 days.
        </p>
      </div>

      {/* Account-wide 100 MB Storage Quota */}
      <Card className={accountSeverity === "critical_95" ? "border-destructive/60" : undefined}>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-primary" /> My Account Media Quota ({formatBytes(budget)})
            </CardTitle>
            <Badge variant={accountSeverity === "critical_95" ? "destructive" : accountSeverity === "ok" ? "success" : "warning"}>
              {accountPct}% used
            </Badge>
          </div>
          <CardDescription>
            Est. {formatBytes(accountTotals.estimated_bytes)} / {formatBytes(budget)} across {ownedRows.length} owned propert{ownedRows.length === 1 ? "y" : "ies"} ({accountTotals.file_count} files)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Progress value={accountPct} />
          <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
            <div>Voice: {formatBytes(accountTotals.voice_bytes)}</div>
            <div>Video: {formatBytes(accountTotals.video_bytes)}</div>
            <div>Photos: {formatBytes(accountTotals.photo_bytes)}</div>
          </div>

          {accountPct >= 85 && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {accountPct >= 100
                ? "Your 100 MB account media limit is reached. Visitors cannot upload new photos, voice, or video messages until you delete old media below (or wait for 7-day auto-expiry)."
                : "You are approaching your 100 MB account media limit. You can delete existing media below to free space immediately."}
            </div>
          )}

          {ownedRows.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                size="sm"
                variant="outline"
                disabled={clearingKey !== null || accountTotals.file_count === 0}
                onClick={() => setConfirmAction({ scope: "media_only" })}
              >
                <Trash2 className="h-4 w-4" />
                {clearingKey === "media_only-all" ? "Deleting Media..." : "Delete All Media (Keep Text Logs)"}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={clearingKey !== null}
                onClick={() => setConfirmAction({ scope: "all_visitor_data" })}
              >
                <Trash2 className="h-4 w-4" />
                {clearingKey === "all_visitor_data-all" ? "Deleting Data..." : "Delete All Visitor Data & Media"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {storageRows.map((row) => {
          const pct = Math.min(100, Math.round((row.estimated_bytes / budget) * 100));
          const isOwner = row.properties?.owner_id === user?.id;
          const propOpKey = `media_only-${row.property_id}`;
          return (
            <Card key={row.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <HardDrive className="h-4 w-4 text-primary" /> {row.properties?.name || "Property"}
                  </CardTitle>
                  <Badge variant="outline">{pct}% of 100 MB</Badge>
                </div>
                <CardDescription>
                  Est. {formatBytes(row.estimated_bytes)} ({row.file_count} files)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Progress value={pct} />
                <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                  <div>Voice: {formatBytes(row.voice_bytes)}</div>
                  <div>Video: {formatBytes(row.video_bytes)}</div>
                  <div>Photos: {formatBytes(row.photo_bytes)}</div>
                </div>
                {isOwner && row.file_count > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs text-destructive hover:text-destructive"
                    disabled={clearingKey !== null}
                    onClick={() =>
                      setConfirmAction({
                        scope: "media_only",
                        propertyId: row.property_id,
                        propertyName: row.properties?.name || "Property",
                      })
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {clearingKey === propOpKey ? "Clearing..." : "Clear Property Media"}
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Active Application Defaults</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <p>Account Media Limit: <strong>{formatBytes(budget)} per user</strong></p>
          <p>Text Message Max: <strong>2,000 chars</strong></p>
          <p>Voice Note Limit: <strong>60s / 1 MB</strong></p>
          <p>Video Note Limit: <strong>30s / 5 MB</strong></p>
          <p>Photo Target: <strong>500 KB (EXIF stripped)</strong></p>
          <p>Media Auto-Delete: <strong>7 days (text/logs 90 days)</strong></p>
        </CardContent>
      </Card>

      {/* Confirmation Modal */}
      <Dialog open={Boolean(confirmAction)} onOpenChange={(open) => { if (!open && !clearingKey) setConfirmAction(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-destructive">
              {confirmAction?.scope === "all_visitor_data"
                ? "Delete All Visitor Data & Media?"
                : confirmAction?.propertyId
                  ? `Clear Media for ${confirmAction.propertyName}?`
                  : "Delete All Uploaded Media?"}
            </DialogTitle>
            <DialogDescription>
              {confirmAction?.scope === "all_visitor_data"
                ? "This will permanently delete all visitor photos, voice/video clips, text chats, visitor session logs, doorbell rings, call records, and delivery requests across your owned properties. Your account, properties, and QR codes will NOT be deleted."
                : confirmAction?.propertyId
                  ? `This will permanently delete all visitor photos, voice messages, and video clips for ${confirmAction.propertyName} and free up storage. Text messages and visitor logs will remain intact.`
                  : "This will permanently delete all visitor photos, voice messages, and video clips across all your owned properties and reset your media storage quota. Text messages and visitor logs will remain intact."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(clearingKey)}
              onClick={() => setConfirmAction(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={Boolean(clearingKey) || !confirmAction}
              onClick={() => confirmAction && executeClearData(confirmAction.scope, confirmAction.propertyId)}
            >
              <Trash2 className="h-4 w-4" />
              {clearingKey ? "Deleting..." : "Confirm Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function PropertySettingsPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [selectedPropId, setSelectedPropId] = useState("");

  const { data: properties = [] } = useQuery({
    queryKey: ["properties", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("properties").select("*").eq("is_archived", false);
      return (data ?? []) as Property[];
    },
  });

  const activePropId = selectedPropId || properties[0]?.id || "";

  const { data: settings } = useQuery({
    queryKey: ["property-settings", activePropId],
    enabled: Boolean(activePropId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("property_settings").select("*").eq("property_id", activePropId).single();
      return data as PropertySettings;
    },
  });

  const updateSetting = async (patch: Partial<PropertySettings>) => {
    if (!settings) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("property_settings").update(patch).eq("id", settings.id);
    if (error) toast({ title: "Update failed", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Settings saved", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["property-settings", activePropId] });
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Availability & Communication Settings" noIndex />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Settings className="h-6 w-6 text-primary" /> Availability & Communication</h1>
          <p className="text-sm text-muted-foreground">Communication availability never reveals physical home occupancy to visitors.</p>
        </div>
        {properties.length > 0 && (
          <NativeSelect value={activePropId} onChange={(e) => setSelectedPropId(e.target.value)} className="w-60">
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        )}
      </div>

      {settings && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Availability & Routing</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Communication Availability</Label>
                <NativeSelect
                  className="mt-1"
                  value={settings.availability_mode}
                  onChange={(e) => updateSetting({ availability_mode: e.target.value as AvailabilityMode })}
                >
                  <option value="available">Available (Calls + Messages)</option>
                  <option value="messages_only">Messages Only</option>
                  <option value="do_not_disturb">Do Not Disturb</option>
                  <option value="custom_schedule">Custom Schedule</option>
                  <option value="temporarily_unavailable">Temporarily Unavailable</option>
                </NativeSelect>
              </div>
              <div>
                <Label>Call Routing Strategy</Label>
                <NativeSelect
                  className="mt-1"
                  value={settings.call_routing_mode}
                  onChange={(e) => updateSetting({ call_routing_mode: e.target.value as CallRoutingMode })}
                >
                  <option value="simultaneous">Ring all eligible members simultaneously</option>
                  <option value="primary_first">Ring primary member first</option>
                  <option value="sequential">Sequential fallback routing</option>
                  <option value="selected_only">Selected members only</option>
                  <option value="messages_only">Messages-only mode</option>
                </NativeSelect>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Ring Timeout (sec)</Label>
                  <Input
                    type="number"
                    min={15}
                    max={120}
                    defaultValue={settings.ring_timeout_seconds}
                    onBlur={(e) => updateSetting({ ring_timeout_seconds: Number(e.target.value) })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Doorbell Cooldown (sec)</Label>
                  <Input
                    type="number"
                    min={5}
                    max={300}
                    defaultValue={settings.doorbell_cooldown_seconds}
                    onBlur={(e) => updateSetting({ doorbell_cooldown_seconds: Number(e.target.value) })}
                    className="mt-1"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Feature Toggles</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {[
                { key: "enable_doorbell", label: "Digital Doorbell", globallyDisabled: false },
                { key: "enable_text_messages", label: "Text Messages", globallyDisabled: false },
                { key: "enable_audio_calls", label: "Live Audio Calls", globallyDisabled: !env.enableAudioCalls },
                { key: "enable_video_calls", label: "Live Video Calls", globallyDisabled: !env.enableVideoCalls },
                { key: "enable_voice_messages", label: "Recorded Voice Messages", globallyDisabled: false },
                { key: "enable_video_messages", label: "Recorded Video Messages", globallyDisabled: false },
                { key: "enable_photo_messages", label: "Photo Messages", globallyDisabled: false },
                { key: "enable_delivery_mode", label: "Delivery Drop-Off Mode", globallyDisabled: false },
              ].map((item) => (
                <div key={item.key} className="flex items-center justify-between text-sm">
                  <span>
                    {item.label}
                    {item.globallyDisabled && (
                      <span className="ml-2 text-xs text-muted-foreground">(Disabled globally)</span>
                    )}
                  </span>
                  <Switch
                    disabled={item.globallyDisabled}
                    checked={!item.globallyDisabled && Boolean(settings[item.key as keyof PropertySettings])}
                    onCheckedChange={(v) => updateSetting({ [item.key]: v })}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export function NotificationsPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const { data: items = [] } = useQuery({
    queryKey: ["notifications", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60);
      return (data ?? []) as NotificationItem[];
    },
  });

  const markAllRead = async () => {
    if (!user) return;
    const supabase = getSupabaseClient();
    await supabase.from("notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("user_id", user.id).eq("is_read", false);
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
  };

  const markOneRead = async (n: NotificationItem) => {
    if (n.is_read) return;
    const supabase = getSupabaseClient();
    await supabase.from("notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("id", n.id);
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
  };

  const deleteNotification = async (id: string) => {
    const supabase = getSupabaseClient();
    await supabase.from("notifications").delete().eq("id", id);
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
  };

  const clearAllNotifications = async () => {
    if (!user) return;
    setClearingAll(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from("notifications").delete().eq("user_id", user.id);
      if (error) throw error;
      setConfirmClearAll(false);
      toast({ title: "All notifications cleared", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    } catch (err) {
      toast({
        title: "Could not clear notifications",
        description: err instanceof Error ? err.message : "Error",
        variant: "destructive",
      });
    } finally {
      setClearingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Notifications" noIndex />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold flex items-center gap-2"><Bell className="h-6 w-6 text-primary" /> Notifications</h1>
        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {items.some((i) => !i.is_read) && (
              <Button size="sm" variant="outline" onClick={markAllRead}>Mark all as read</Button>
            )}
            <Button size="sm" variant="destructive" onClick={() => setConfirmClearAll(true)}>
              <Trash2 className="h-4 w-4" /> Clear all
            </Button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications" description="Doorbell rings, calls, messages, and delivery alerts appear here." />
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <Card key={n.id} className={n.is_read ? "opacity-75" : "border-primary/40"}>
              <CardContent className="flex items-center justify-between gap-3 p-4">
                <Link to={n.deep_link || "/dashboard"} className="flex-1" onClick={() => markOneRead(n)}>
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-sm">{n.title}</p>
                    {!n.is_read && <Badge variant="destructive" className="text-[10px]">New</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{n.body}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{formatRelativeTime(n.created_at)}</p>
                </Link>
                <Button size="icon" variant="ghost" onClick={() => deleteNotification(n.id)} aria-label="Delete notification">
                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={confirmClearAll} onOpenChange={(open) => { if (!open && !clearingAll) setConfirmClearAll(false); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-destructive">Clear All Notifications?</DialogTitle>
            <DialogDescription>
              This will permanently delete all notifications from your inbox. Your visitor history, messages, and properties will not be affected.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={clearingAll} onClick={() => setConfirmClearAll(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={clearingAll} onClick={clearAllNotifications}>
              <Trash2 className="h-4 w-4" />
              {clearingAll ? "Clearing..." : "Clear All"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function DevicesPushPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [subscribing, setSubscribing] = useState(false);

  const pushSupported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;

  const { data: devices = [] } = useQuery({
    queryKey: ["push-devices", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("push_subscriptions").select("*").eq("user_id", user!.id);
      return data ?? [];
    },
  });

  const { data: prefs } = useQuery({
    queryKey: ["notif-prefs", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("notification_preferences").select("*").eq("user_id", user!.id).maybeSingle();
      return data as NotificationPreferences | null;
    },
  });

  const registerPush = async () => {
    if (!pushSupported) {
      toast({ title: "Web Push not supported in this browser", variant: "warning" });
      return;
    }
    if (!isVapidConfigured) {
      toast({ title: "VAPID Public Key not configured", description: "Set VITE_VAPID_PUBLIC_KEY in environment.", variant: "warning" });
      return;
    }
    setSubscribing(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Notification permission denied");

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(env.vapidPublicKey) as BufferSource,
      });

      const json = sub.toJSON();
      const supabase = getSupabaseClient();
      const { error } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: user!.id,
          endpoint: json.endpoint!,
          p256dh: json.keys!.p256dh!,
          auth_key: json.keys!.auth!,
          device_label: navigator.userAgent.slice(0, 60),
          is_active: true,
        },
        { onConflict: "endpoint" }
      );
      if (error) throw error;
      toast({ title: "Device registered for Web Push", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["push-devices"] });
    } catch (err) {
      toast({ title: "Push registration failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setSubscribing(false);
    }
  };

  const revokeDevice = async (id: string) => {
    const supabase = getSupabaseClient();
    await supabase.from("push_subscriptions").delete().eq("id", id);
    queryClient.invalidateQueries({ queryKey: ["push-devices"] });
  };

  const togglePref = async (key: keyof NotificationPreferences, val: boolean) => {
    if (!prefs) return;
    const supabase = getSupabaseClient();
    await supabase.from("notification_preferences").update({ [key]: val }).eq("id", prefs.id);
    queryClient.invalidateQueries({ queryKey: ["notif-prefs"] });
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Devices & Web Push" noIndex />
      <h1 className="text-2xl font-bold flex items-center gap-2"><Smartphone className="h-6 w-6 text-primary" /> Devices & Push Notifications</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Register This Device</CardTitle>
          <CardDescription>
            Web Push delivers alerts when the app is closed on supported browsers. On iPhone/iPad (iOS 16.4+), add NestDoor to your Home Screen via Safari Share → Add to Home Screen first.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button onClick={registerPush} disabled={subscribing || !pushSupported}>
            {subscribing ? "Registering..." : pushSupported ? "Enable Push Alerts on This Device" : "Web Push Unsupported"}
          </Button>
          {devices.map((d: { id: string; device_label: string; created_at: string }) => (
            <div key={d.id} className="flex items-center justify-between rounded-lg border p-3 text-xs">
              <div>
                <p className="font-medium">{d.device_label}</p>
                <p className="text-muted-foreground">Registered {formatRelativeTime(d.created_at)}</p>
              </div>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => revokeDevice(d.id)}>Revoke</Button>
            </div>
          ))}
        </CardContent>
      </Card>

      {prefs && (
        <Card>
          <CardHeader><CardTitle className="text-base">Notification Privacy & Preferences</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {[
              { key: "show_lockscreen_preview", label: "Show visitor message content on lock-screen push previews (off by default for privacy)" },
              { key: "doorbell_alerts", label: "Doorbell ring alerts" },
              { key: "call_alerts", label: "Incoming audio/video call alerts" },
              { key: "message_alerts", label: "Text & voice message alerts" },
              { key: "delivery_alerts", label: "Delivery notifications" },
              { key: "quiet_hours_enabled", label: "Enable quiet hours" },
            ].map((p) => (
              <div key={p.key} className="flex items-center justify-between gap-4 text-sm">
                <span>{p.label}</span>
                <Switch
                  checked={Boolean(prefs[p.key as keyof NotificationPreferences])}
                  onCheckedChange={(v) => togglePref(p.key as keyof NotificationPreferences, v)}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function ProfilePage() {
  const { profile, refreshProfile } = useAuthStore();
  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [countryCode, setCountryCode] = useState("+91");
  const [mobile, setMobile] = useState((profile?.mobile_number || "").replace(/\D/g, "").slice(0, 10));
  const [language, setLanguage] = useState<AppLanguage>(profile?.preferred_language || "en");
  const [timezone, setTimezone] = useState(profile?.timezone || "Asia/Kolkata");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (mobile && !/^[0-9]{10}$/.test(mobile)) {
      toast({ title: "Enter a valid 10-digit mobile number (numbers only)", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName,
          country_code: countryCode,
          mobile_number: mobile || null,
          preferred_language: language,
          timezone,
        })
        .eq("id", profile.id);
      if (error) throw error;
      await refreshProfile();
      toast({ title: "Profile updated", variant: "success" });
    } catch (err) {
      toast({ title: "Update failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageMeta title="Profile" noIndex />
      <h1 className="text-2xl font-bold flex items-center gap-2"><User className="h-6 w-6 text-primary" /> My Profile</h1>
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <Label>Full Name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required className="mt-1" />
            </div>
            <div>
              <Label>Email ({profile?.email_verified ? "Verified" : "Unverified"})</Label>
              <Input value={profile?.email || ""} disabled className="mt-1" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label>Code</Label>
                <NativeSelect value={countryCode} onChange={(e) => setCountryCode(e.target.value)} className="mt-1">
                  {COUNTRY_CODES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </NativeSelect>
              </div>
              <div className="col-span-2">
                <Label>Mobile Number (Unverified Contact)</Label>
                <Input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={10}
                  placeholder="10-digit mobile number"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  className="mt-1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Language</Label>
                <NativeSelect value={language} onChange={(e) => setLanguage(e.target.value as AppLanguage)} className="mt-1">
                  {SUPPORTED_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </NativeSelect>
              </div>
              <div>
                <Label>Time Zone</Label>
                <NativeSelect value={timezone} onChange={(e) => setTimezone(e.target.value)} className="mt-1">
                  {COMMON_TIMEZONES.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
                </NativeSelect>
              </div>
            </div>
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save Profile"}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function SecurityPage() {
  const { signOut } = useAuthStore();
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState("");
  const [changing, setChanging] = useState(false);

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChanging(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      toast({ title: "Password changed", variant: "success" });
    } catch (err) {
      toast({ title: "Failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setChanging(false);
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm("PERMANENT ACTION: Delete your account, properties, QR codes, and visitor data?")) return;
    try {
      const supabase = getSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const res = await fetch(`${env.supabaseUrl}/functions/v1/delete-user-account`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: env.supabaseKey,
          Authorization: `Bearer ${data.session?.access_token}`,
        },
      });
      if (!res.ok) throw new Error("Could not delete account");
      await signOut();
      toast({ title: "Account deleted" });
      navigate("/");
    } catch (err) {
      toast({ title: "Account deletion failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageMeta title="Account Security" noIndex />
      <h1 className="text-2xl font-bold flex items-center gap-2"><Shield className="h-6 w-6 text-primary" /> Security & Privacy</h1>

      <Card>
        <CardHeader><CardTitle className="text-base">Change Password</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="space-y-3">
            <Input type="password" minLength={8} required placeholder="New password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            <Button type="submit" disabled={changing}>{changing ? "Updating..." : "Update Password"}</Button>
          </form>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Delete Account</CardTitle>
          <CardDescription>Permanently deletes your profile, owned properties, QR codes, and associated media files.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={deleteAccount}>Delete My Account</Button>
        </CardContent>
      </Card>
    </div>
  );
}
