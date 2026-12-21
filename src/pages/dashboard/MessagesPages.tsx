import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, BellRing, CheckCircle2, MessageSquare } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { useAuthStore } from "@/stores/authStore";
import type { Conversation, DoorbellEvent } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ConversationThread } from "@/components/messaging/ConversationThread";
import { EmptyState, PageMeta } from "@/components/common/ErrorBoundary";
import { formatRelativeTime } from "@/utils/format";
import { toast } from "@/stores/toastStore";

interface ConversationRow extends Conversation {
  properties?: { name: string } | null;
  visitor_sessions?: {
    visitor_auth_uid: string;
    status?: string;
    expires_at?: string;
    visitor_details?: { full_name: string } | null;
  } | null;
}

function getConversationDisplayStatus(conv: ConversationRow): string {
  const sessStatus = conv.visitor_sessions?.status;
  if (conv.status !== "open") return conv.status;
  if (sessStatus && sessStatus !== "active") return sessStatus;
  if (conv.visitor_sessions?.expires_at && new Date(conv.visitor_sessions.expires_at).getTime() <= Date.now()) {
    return "expired";
  }
  return "open";
}

export function MessagesInboxPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const { user, profile } = useAuthStore();
  const queryClient = useQueryClient();

  const { data: conversations = [] } = useQuery({
    queryKey: ["conversations", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("conversations")
        .select("*, properties(name), visitor_sessions(visitor_auth_uid, status, expires_at, visitor_details(full_name))")
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(50);
      if (error) throw error;
      return data as ConversationRow[];
    },
  });

  const activeConv = conversations.find((c) => c.id === conversationId) ?? conversations[0] ?? null;
  const isMobileDetailView = Boolean(conversationId && conversations.some((c) => c.id === conversationId));

  const { data: pendingDoorbells = [] } = useQuery({
    queryKey: ["doorbells-conv", activeConv?.session_id],
    enabled: Boolean(activeConv?.session_id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from("doorbell_events")
        .select("*")
        .eq("session_id", activeConv!.session_id)
        .order("created_at", { ascending: false })
        .limit(3);
      return (data ?? []) as DoorbellEvent[];
    },
  });

  useEffect(() => {
    const supabase = getSupabaseClient();
    const ch = supabase
      .channel("inbox-updates")
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, () => {
        queryClient.invalidateQueries({ queryKey: ["conversations"] });
        queryClient.invalidateQueries({ queryKey: ["messages"] });
        queryClient.invalidateQueries({ queryKey: ["visitor-history"] });
        queryClient.invalidateQueries({ queryKey: ["visitor-detail"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "visitor_sessions" }, () => {
        queryClient.invalidateQueries({ queryKey: ["conversations"] });
        queryClient.invalidateQueries({ queryKey: ["visitor-history"] });
        queryClient.invalidateQueries({ queryKey: ["visitor-detail"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "doorbell_events" }, () => {
        queryClient.invalidateQueries({ queryKey: ["doorbells-conv"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [queryClient]);

  const acknowledgeDoorbell = async (doorbellId: string) => {
    const supabase = getSupabaseClient();
    await supabase
      .from("doorbell_events")
      .update({
        status: "acknowledged",
        acknowledged_by: user?.id,
        acknowledged_at: new Date().toISOString(),
        quick_reply_text: "We received your doorbell ring and are checking now.",
      })
      .eq("id", doorbellId);
    toast({ title: "Doorbell acknowledged", variant: "success" });
    queryClient.invalidateQueries({ queryKey: ["doorbells-conv"] });
  };

  const toggleConversationStatus = async (conv: ConversationRow) => {
    const supabase = getSupabaseClient();
    const isCurrentlyOpen = getConversationDisplayStatus(conv) === "open";
    const next = isCurrentlyOpen ? "closed" : "open";
    const nowIso = new Date().toISOString();

    const { error: convErr } = await supabase
      .from("conversations")
      .update({
        status: next,
        closed_at: next === "closed" ? nowIso : null,
      })
      .eq("id", conv.id);

    if (convErr) {
      toast({ title: "Could not update conversation", description: convErr.message, variant: "destructive" });
      return;
    }

    await supabase
      .from("visitor_sessions")
      .update(next === "closed" ? { status: "closed", ended_at: nowIso } : { status: "active", ended_at: null })
      .eq("id", conv.session_id);

    toast({
      title: next === "closed" ? "Conversation closed" : "Conversation reopened",
      variant: "success",
    });
    queryClient.invalidateQueries({ queryKey: ["conversations"] });
    queryClient.invalidateQueries({ queryKey: ["visitor-history"] });
    queryClient.invalidateQueries({ queryKey: ["visitor-detail"] });
  };

  const blockVisitor = async (conv: ConversationRow) => {
    if (!user || !conv.visitor_sessions?.visitor_auth_uid) return;
    if (!window.confirm("Block this visitor session identity from initiating new sessions on this property? Note: browser-based blocking cannot permanently identify every returning person across cleared cookies or devices.")) return;
    const supabase = getSupabaseClient();
    await supabase.from("blocked_visitors").insert({
      property_id: conv.property_id,
      blocked_by: user.id,
      visitor_auth_uid: conv.visitor_sessions.visitor_auth_uid,
      visitor_name_snapshot: conv.visitor_sessions.visitor_details?.full_name ?? "Visitor",
    });
    toast({ title: "Visitor blocked for this property", variant: "success" });
  };

  return (
    <div className="space-y-4">
      <PageMeta title="Messages" noIndex />
      <h1 className="text-2xl font-bold">Visitor Messages</h1>

      {conversations.length === 0 ? (
        <EmptyState icon={MessageSquare} title="No conversations yet" description="When visitors scan a QR code and check in, their messages appear here." />
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-12">
          <Card className={`min-w-0 lg:col-span-4 ${isMobileDetailView ? "hidden lg:block" : "block"}`}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Conversations</CardTitle>
            </CardHeader>
            <CardContent className="max-h-[65vh] space-y-2 overflow-y-auto p-3 pt-0 sm:p-6 sm:pt-0 lg:max-h-[600px]">
              {conversations.map((c) => {
                const name = c.visitor_sessions?.visitor_details?.full_name || "Visitor";
                const isSelected = activeConv?.id === c.id;
                const convStatus = getConversationDisplayStatus(c);
                return (
                  <Link
                    key={c.id}
                    to={`/dashboard/messages/${c.id}`}
                    className={`block min-w-0 rounded-lg border p-3 text-sm transition-colors ${
                      isSelected ? "border-primary bg-primary/5" : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-semibold">{name}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {convStatus !== "open" && <Badge variant="secondary">{convStatus}</Badge>}
                        {c.unread_owner_count > 0 && <Badge>{c.unread_owner_count}</Badge>}
                      </div>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{c.properties?.name}</p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {c.last_message_preview || "Checked in"} • {formatRelativeTime(c.last_message_at || c.created_at)}
                    </p>
                  </Link>
                );
              })}
            </CardContent>
          </Card>

          <div className={`min-w-0 space-y-3 lg:col-span-8 ${isMobileDetailView ? "block" : "hidden lg:block"}`}>
            {activeConv && user && (() => {
              const activeStatus = getConversationDisplayStatus(activeConv);
              const isOpen = activeStatus === "open";
              return (
              <>
                <Card className="min-w-0">
                  <CardContent className="flex flex-col gap-3 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-4">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Button asChild size="sm" variant="ghost" className="shrink-0 px-2 lg:hidden">
                        <Link to="/dashboard/messages" aria-label="Back to conversations">
                          <ArrowLeft className="h-4 w-4" />
                        </Link>
                      </Button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">
                          {activeConv.visitor_sessions?.visitor_details?.full_name || "Visitor"}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {activeConv.properties?.name} • Status: {activeStatus}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {pendingDoorbells.find((d) => d.status === "pending") && (
                        <Button
                          size="sm"
                          onClick={() => acknowledgeDoorbell(pendingDoorbells.find((d) => d.status === "pending")!.id)}
                        >
                          <BellRing className="h-4 w-4" /> Acknowledge Doorbell
                        </Button>
                      )}
                      {pendingDoorbells[0]?.status === "acknowledged" && (
                        <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" /> Doorbell Acknowledged</Badge>
                      )}
                      <Button size="sm" variant="outline" onClick={() => toggleConversationStatus(activeConv)}>
                        {isOpen ? "Close Chat" : "Reopen Chat"}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => blockVisitor(activeConv)}>
                        <Ban className="h-4 w-4" /> Block
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <ConversationThread
                  conversationId={activeConv.id}
                  propertyId={activeConv.property_id}
                  currentUserId={user.id}
                  senderRole="member"
                  senderDisplayName={profile?.full_name || "Resident"}
                  disabled={!isOpen}
                />
              </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
