import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Building2,
  HardDrive,
  MessageSquare,
  Package,
  PhoneMissed,
  Plus,
  QrCode,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getSupabaseClient } from "@/services/supabase/client";
import { useAuthStore } from "@/stores/authStore";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/badge";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { APP_LIMITS } from "@/constants/limits";
import { formatBytes, formatRelativeTime } from "@/utils/format";

const CHART_COLORS = ["#0f766e", "#0284c7", "#d97706", "#7c3aed", "#db2777"];

export function DashboardOverviewPage() {
  const { user } = useAuthStore();

  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-overview", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const now = new Date();
      const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const startWeek = new Date(now.getTime() - 7 * 86400_000).toISOString();
      const startMonth = new Date(now.getTime() - 30 * 86400_000).toISOString();

      const [propsRes, qrRes, sessionsRes, convRes, callsRes, delivRes, membersRes, storageRes, doorbellRes] =
        await Promise.all([
          supabase.from("properties").select("*").eq("is_archived", false),
          supabase.from("qr_codes").select("id, label, property_id, is_active, scan_count"),
          supabase
            .from("visitor_sessions")
            .select("id, property_id, qr_code_id, purpose, created_at, visitor_details(full_name)")
            .gte("created_at", startMonth)
            .order("created_at", { ascending: false }),
          supabase
            .from("conversations")
            .select("id, unread_owner_count, last_message_preview, last_message_at")
            .order("last_message_at", { ascending: false, nullsFirst: false })
            .limit(10),
          supabase.from("calls").select("id, call_type, status, created_at").order("created_at", { ascending: false }).limit(50),
          supabase.from("delivery_requests").select("id, delivery_type, status, visitor_name, created_at").order("created_at", { ascending: false }).limit(20),
          supabase.from("property_members").select("id, is_suspended").eq("is_suspended", false),
          supabase.from("storage_usage").select("property_id, estimated_bytes"),
          supabase.from("doorbell_events").select("id, visitor_name, status, created_at").order("created_at", { ascending: false }).limit(10),
        ]);

      const sessions = sessionsRes.data ?? [];
      const visitorsToday = sessions.filter((s) => s.created_at >= startToday).length;
      const visitorsWeek = sessions.filter((s) => s.created_at >= startWeek).length;
      const visitorsMonth = sessions.length;
      const unreadMessages = (convRes.data ?? []).reduce((sum, c) => sum + (c.unread_owner_count || 0), 0);
      const missedCalls = (callsRes.data ?? []).filter((c) => c.status === "missed").length;
      const pendingDeliveries = (delivRes.data ?? []).filter((d) => ["requested", "acknowledged", "instructions_sent"].includes(d.status)).length;
      const incomingRequests = (doorbellRes.data ?? []).filter((d) => d.status === "pending").length;
      const ownedPropIds = new Set((propsRes.data ?? []).filter((p) => p.owner_id === user?.id).map((p) => p.id));
      const totalStorageBytes = (storageRes.data ?? [])
        .filter((r) => ownedPropIds.has(r.property_id))
        .reduce((sum, r) => sum + Number(r.estimated_bytes || 0), 0);

      return {
        properties: propsRes.data ?? [],
        qrCodes: qrRes.data ?? [],
        sessions,
        conversations: convRes.data ?? [],
        calls: callsRes.data ?? [],
        deliveries: delivRes.data ?? [],
        doorbells: doorbellRes.data ?? [],
        stats: {
          totalProperties: (propsRes.data ?? []).length,
          activeQrs: (qrRes.data ?? []).filter((q) => q.is_active).length,
          visitorsToday,
          visitorsWeek,
          visitorsMonth,
          unreadMessages,
          missedCalls,
          incomingRequests,
          pendingDeliveries,
          activeMembers: (membersRes.data ?? []).length,
          totalStorageBytes,
        },
      };
    },
  });

  const activityByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000);
      map.set(d.toISOString().slice(5, 10), 0);
    }
    for (const s of data?.sessions ?? []) {
      const key = s.created_at.slice(5, 10);
      if (map.has(key)) map.set(key, (map.get(key) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([day, count]) => ({ day, visitors: count }));
  }, [data?.sessions]);

  const commBreakdown = useMemo(() => {
    return [
      { name: "Doorbell", value: data?.doorbells.length ?? 0 },
      { name: "Calls", value: data?.calls.length ?? 0 },
      { name: "Deliveries", value: data?.deliveries.length ?? 0 },
      { name: "Chats", value: data?.conversations.length ?? 0 },
    ].filter((x) => x.value > 0);
  }, [data]);

  const hourlyData = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, h) => ({ hour: `${h}h`, count: 0 }));
    for (const s of data?.sessions ?? []) {
      const hr = new Date(s.created_at).getHours();
      if (buckets[hr]) buckets[hr].count += 1;
    }
    return buckets.filter((_, i) => i % 2 === 0 || buckets[i].count > 0);
  }, [data?.sessions]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive p-6">
        <p className="text-sm text-destructive">Failed to load dashboard: {error.message}</p>
      </Card>
    );
  }

  const s = data!.stats;
  const statCards = [
    { label: "Total Properties", value: s.totalProperties, icon: Building2 },
    { label: "Active QR Codes", value: s.activeQrs, icon: QrCode },
    { label: "Visitors Today", value: s.visitorsToday, icon: Users },
    { label: "Visitors (7 Days)", value: s.visitorsWeek, icon: Users },
    { label: "Visitors (30 Days)", value: s.visitorsMonth, icon: Users },
    { label: "Unread Messages", value: s.unreadMessages, icon: MessageSquare },
    { label: "Missed Calls", value: s.missedCalls, icon: PhoneMissed },
    { label: "Incoming Requests", value: s.incomingRequests, icon: Bell },
    { label: "Pending Deliveries", value: s.pendingDeliveries, icon: Package },
    { label: "Active Members", value: s.activeMembers, icon: Users },
    { label: "Account Storage", value: `${formatBytes(s.totalStorageBytes)} / 100 MB`, icon: HardDrive },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Dashboard Overview" noIndex />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard Overview</h1>
          <p className="text-sm text-muted-foreground">Live summary across your properties, entrances, and visitors.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link to="/dashboard/properties/new"><Plus className="h-4 w-4" /> New Property</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/dashboard/qr"><QrCode className="h-4 w-4" /> Manage QR Codes</Link>
          </Button>
        </div>
      </div>

      {s.totalStorageBytes >= APP_LIMITS.DEFAULT_USER_STORAGE_BYTES * 0.85 && (
        <Card className="border-destructive/50 bg-destructive/10">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <p className="text-destructive">
              {s.totalStorageBytes >= APP_LIMITS.DEFAULT_USER_STORAGE_BYTES
                ? "Your 100 MB account media quota is full. Delete old media or visitor data to resume photo, voice, and video uploads."
                : "You are nearing your 100 MB account media storage limit."}
            </p>
            <Button asChild size="sm" variant="destructive">
              <Link to="/dashboard/usage">Manage &amp; Delete Media</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Stat Cards */}
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
        {statCards.map((c) => (
          <Card key={c.label}>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">{c.label}</p>
                <p className="mt-1 text-2xl font-bold">{c.value}</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <c.icon className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Visitor Activity (Last 7 Days)</CardTitle>
            <CardDescription>Verified visitor check-ins across all properties</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activityByDay}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="day" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="visitors" fill="#0f766e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Communication Breakdown</CardTitle>
            <CardDescription>Events by interaction type</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {commBreakdown.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                No visitor events recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={commBreakdown} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={3}>
                    {commBreakdown.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Entrance & Hourly Distribution */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">QR Entrance Scan Activity</CardTitle>
          </CardHeader>
          <CardContent className="h-56">
            {(data?.qrCodes ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Create a QR code to see scan statistics.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={(data?.qrCodes ?? []).map((q) => ({ name: q.label, scans: q.scan_count }))}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="name" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="scans" fill="#0284c7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Hourly Visitor Distribution</CardTitle>
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlyData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="hour" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip />
                <Bar dataKey="count" fill="#7c3aed" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent Lists */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Recent Doorbell & Visitor Requests</CardTitle>
            <Link to="/dashboard/visitors" className="text-xs text-primary hover:underline">View all</Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {(data?.doorbells ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No recent doorbell rings.</p>
            ) : (
              data!.doorbells.slice(0, 5).map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <div>
                    <p className="font-medium">{d.visitor_name}</p>
                    <p className="text-xs text-muted-foreground">{formatRelativeTime(d.created_at)}</p>
                  </div>
                  <Badge variant={d.status === "pending" ? "warning" : "secondary"}>{d.status}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Recent Deliveries</CardTitle>
            <Link to="/dashboard/deliveries" className="text-xs text-primary hover:underline">Manage</Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {(data?.deliveries ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No delivery requests yet.</p>
            ) : (
              data!.deliveries.slice(0, 5).map((del) => (
                <div key={del.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <div>
                    <p className="font-medium">{del.visitor_name} • {del.delivery_type}</p>
                    <p className="text-xs text-muted-foreground">{formatRelativeTime(del.created_at)}</p>
                  </div>
                  <Badge variant="outline">{del.status.replace(/_/g, " ")}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
