import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, History, Printer, Search, Trash2 } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { useAuthStore } from "@/stores/authStore";
import { buildSafeCsv, downloadCsvFile } from "@/utils/csv";
import { buildVisitorReportPdf } from "@/utils/visitorReportPdf";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageMeta } from "@/components/common/ErrorBoundary";
import { toast } from "@/stores/toastStore";

interface SessionRow {
  id: string;
  property_id: string;
  qr_code_id: string;
  purpose: string;
  status: string;
  expires_at: string;
  created_at: string;
  properties?: { name: string } | null;
  qr_codes?: { label: string } | null;
  visitor_details?: { full_name: string; mobile_number: string | null; email: string | null } | null;
  conversations?: Array<{ id?: string; status: string }> | { id?: string; status: string } | null;
}

function getEffectiveSessionStatus(session: {
  status: string;
  expires_at?: string | null;
  conversations?: Array<{ status?: string }> | { status?: string } | null;
}): string {
  if (session.status !== "active") return session.status;
  const conv = Array.isArray(session.conversations) ? session.conversations[0] : session.conversations;
  if (conv?.status && conv.status !== "open") return "closed";
  if (session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) return "expired";
  return "active";
}

export function VisitorHistoryPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [datePreset, setDatePreset] = useState<"all" | "today" | "7d" | "30d">("30d");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ["visitor-history", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("visitor_sessions")
        .select("*, properties(name), qr_codes(label), visitor_details(full_name, mobile_number, email), conversations(status)")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as SessionRow[];
    },
  });

  const filtered = useMemo(() => {
    const now = Date.now();
    return sessions.filter((s) => {
      const name = s.visitor_details?.full_name?.toLowerCase() || "";
      const prop = s.properties?.name?.toLowerCase() || "";
      const q = search.toLowerCase();
      if (q && !name.includes(q) && !prop.includes(q) && !s.purpose.includes(q)) return false;

      const createdMs = new Date(s.created_at).getTime();
      if (datePreset === "today") {
        const today = new Date().toISOString().slice(0, 10);
        if (!s.created_at.startsWith(today)) return false;
      } else if (datePreset === "7d" && now - createdMs > 7 * 86400_000) {
        return false;
      } else if (datePreset === "30d" && now - createdMs > 30 * 86400_000) {
        return false;
      }
      return true;
    });
  }, [datePreset, search, sessions]);

  const exportCsv = () => {
    // Excludes sensitive media files & optional personal phone/email by default for privacy
    const csv = buildSafeCsv(
      ["Visitor Name", "Property", "Entrance", "Purpose", "Status", "Timestamp (UTC)"],
      filtered.map((s) => [
        s.visitor_details?.full_name || "Visitor",
        s.properties?.name || "",
        s.qr_codes?.label || "",
        s.purpose.replace(/_/g, " "),
        getEffectiveSessionStatus(s),
        s.created_at,
      ])
    );
    downloadCsvFile(`nestdoor-visitors-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  const exportPdf = () => {
    const presetLabels: Record<typeof datePreset, string> = {
      today: "Today",
      "7d": "Last 7 Days",
      "30d": "Last 30 Days",
      all: "All Time",
    };

    const doc = buildVisitorReportPdf(
      filtered.map((s) => ({
        visitorName: s.visitor_details?.full_name || "Visitor",
        propertyName: s.properties?.name || "-",
        entranceLabel: s.qr_codes?.label || "",
        purpose: s.purpose,
        status: getEffectiveSessionStatus(s),
        createdAt: s.created_at,
      })),
      {
        datePresetLabel: presetLabels[datePreset],
        searchQuery: search,
      }
    );
    doc.save(`nestdoor-visitor-report-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const bulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedIds.length} selected visitor record(s)?`)) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("visitor_sessions").delete().in("id", selectedIds);
    if (error) toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    else {
      setSelectedIds([]);
      toast({ title: "Visitor records deleted", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["visitor-history"] });
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Visitor History & Reports" noIndex />
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Visitor History & Reports</h1>
          <p className="text-sm text-muted-foreground">Search, filter, audit, and export visitor sessions.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}><Download className="h-4 w-4" /> CSV</Button>
          <Button variant="outline" size="sm" onClick={exportPdf}><Download className="h-4 w-4" /> PDF</Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
          {selectedIds.length > 0 && (
            <Button variant="destructive" size="sm" onClick={bulkDelete}><Trash2 className="h-4 w-4" /> Delete ({selectedIds.length})</Button>
          )}
        </div>
      </div>

      <Card className="no-print">
        <CardContent className="flex flex-wrap gap-3 p-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search visitor, property, purpose..." className="pl-9" />
          </div>
          <NativeSelect value={datePreset} onChange={(e) => setDatePreset(e.target.value as typeof datePreset)} className="w-44">
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="all">All time</option>
          </NativeSelect>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading visitor history...</p>
      ) : filtered.length === 0 ? (
        <EmptyState icon={History} title="No matching visitor records" description="Visitor check-ins appear here once a QR code is scanned." />
      ) : (
        <div className="space-y-2">
          {filtered.map((s) => (
            <Card key={s.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(s.id)}
                    onChange={(e) =>
                      setSelectedIds((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)))
                    }
                    aria-label="Select visitor record"
                  />
                  <div>
                    <Link to={`/dashboard/visitors/${s.id}`} className="font-semibold hover:underline">
                      {s.visitor_details?.full_name || "Visitor"}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {s.properties?.name} • {s.qr_codes?.label} • {s.purpose.replace(/_/g, " ")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground">{new Date(s.created_at).toLocaleString()}</span>
                  {(() => {
                    const effectiveStatus = getEffectiveSessionStatus(s);
                    return (
                      <Badge variant={effectiveStatus === "active" ? "success" : "secondary"}>
                        {effectiveStatus}
                      </Badge>
                    );
                  })()}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function VisitorDetailPage() {
  const { visitorId } = useParams<{ visitorId: string }>();
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["visitor-detail", visitorId],
    enabled: Boolean(visitorId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data: session, error: qErr } = await supabase
        .from("visitor_sessions")
        .select("*, properties(name), qr_codes(label), visitor_details(*), conversations(id, status)")
        .eq("id", visitorId)
        .maybeSingle();
      if (qErr) throw qErr;
      return session;
    },
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading visitor record...</p>;
  if (isError || !data) {
    return (
      <Card className="mx-auto max-w-lg p-6 space-y-3">
        <p className="text-sm text-destructive">
          {(error as { message?: string } | null)?.message || "Visitor record not found."}
        </p>
        <Button asChild size="sm"><Link to="/dashboard/visitors">Back to Visitor History</Link></Button>
      </Card>
    );
  }

  const linkedConversation = Array.isArray(data.conversations) ? data.conversations[0] : data.conversations;
  const effectiveStatus = getEffectiveSessionStatus(data);

  return (
    <div className="space-y-4">
      <PageMeta title="Visitor Details" noIndex />
      <h1 className="text-2xl font-bold">{data.visitor_details?.full_name || "Visitor Session"}</h1>
      <Card>
        <CardHeader><CardTitle className="text-base">Session Summary</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <p><strong>Property:</strong> {data.properties?.name}</p>
          <p><strong>Entrance:</strong> {data.qr_codes?.label}</p>
          <p><strong>Purpose:</strong> {data.purpose.replace(/_/g, " ")}</p>
          <p><strong>Status:</strong> {effectiveStatus}</p>
          <p><strong>Phone:</strong> {data.visitor_details?.mobile_number || "Not provided"}</p>
          <p><strong>Email:</strong> {data.visitor_details?.email || "Not provided"}</p>
          <p className="sm:col-span-2"><strong>Notes:</strong> {data.visitor_details?.purpose_description || "None"}</p>
        </CardContent>
      </Card>
      {linkedConversation?.id && (
        <Button asChild><Link to={`/dashboard/messages/${linkedConversation.id}`}>Open Conversation Thread</Link></Button>
      )}
    </div>
  );
}
