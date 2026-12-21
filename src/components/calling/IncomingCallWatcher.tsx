import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Phone, PhoneIncoming, PhoneOff, Video } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { env } from "@/lib/env";
import { useAuthStore } from "@/stores/authStore";
import type { CallRecord } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface IncomingCallRow extends CallRecord {
  properties?: { name: string } | null;
  qr_codes?: { label: string } | null;
  visitor_sessions?: {
    visitor_details?: { full_name: string } | null;
  } | null;
}

function playRingChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };
    playTone(659.25, now, 0.18);
    playTone(880, now + 0.2, 0.26);
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 700);
  } catch {
    // Ignore autoplay restrictions before first user interaction
  }
}

export function IncomingCallWatcher() {
  const { user } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const callsEnabled = env.enableAudioCalls || env.enableVideoCalls;

  const { data: incomingCalls = [] } = useQuery({
    queryKey: ["incoming-calls-global", user?.id],
    enabled: Boolean(user && callsEnabled),
    refetchInterval: 10_000,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from("calls")
        .select("*, properties(name), qr_codes(label), visitor_sessions(visitor_details(full_name))")
        .in("status", ["requesting", "ringing"])
        .gt("expires_at", nowIso)
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return (data ?? []) as IncomingCallRow[];
    },
  });

  useEffect(() => {
    if (!user || !callsEnabled) return;
    const supabase = getSupabaseClient();
    const ch = supabase
      .channel(`global-calls-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "calls" }, () => {
        queryClient.invalidateQueries({ queryKey: ["incoming-calls-global"] });
        queryClient.invalidateQueries({ queryKey: ["calls"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [callsEnabled, queryClient, user]);

  const activeRing =
    incomingCalls.find((c) => {
      const startedMs = new Date(c.ringing_started_at || c.created_at).getTime();
      const timeoutMs = ((c.ring_timeout_seconds || 45) + 3) * 1000;
      return new Date(c.expires_at).getTime() > Date.now() && (Number.isNaN(startedMs) || Date.now() - startedMs <= timeoutMs);
    }) ?? null;

  useEffect(() => {
    const stale = incomingCalls.filter((c) => {
      const startedMs = new Date(c.ringing_started_at || c.created_at).getTime();
      const timeoutMs = ((c.ring_timeout_seconds || 45) + 3) * 1000;
      return new Date(c.expires_at).getTime() <= Date.now() || (!Number.isNaN(startedMs) && Date.now() - startedMs > timeoutMs);
    });
    if (stale.length === 0) return;
    const supabase = getSupabaseClient();
    stale.forEach((c) => {
      supabase
        .rpc("update_call_state", { p_call_id: c.id, p_new_status: "missed", p_reason: "ring_timeout" })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ["incoming-calls-global"] });
          queryClient.invalidateQueries({ queryKey: ["calls"] });
        });
    });
  }, [incomingCalls, queryClient]);

  useEffect(() => {
    if (!activeRing) return;
    playRingChime();
    const id = window.setInterval(playRingChime, 2600);
    return () => window.clearInterval(id);
  }, [activeRing]);

  if (!callsEnabled || !activeRing || location.pathname === "/dashboard/calls") {
    return null;
  }

  const visitorName = activeRing.visitor_sessions?.visitor_details?.full_name || "Visitor";
  const propertyLabel = activeRing.properties?.name || "Property";
  const entranceLabel = activeRing.qr_codes?.label;

  const handleDecline = async () => {
    const supabase = getSupabaseClient();
    await supabase.rpc("update_call_state", {
      p_call_id: activeRing.id,
      p_new_status: "rejected",
      p_reason: "declined",
    });
    queryClient.invalidateQueries({ queryKey: ["incoming-calls-global"] });
    queryClient.invalidateQueries({ queryKey: ["calls"] });
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[calc(100%-2rem)] max-w-sm">
      <Card className="border-2 border-primary bg-background shadow-2xl">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground animate-pulse">
              {activeRing.call_type === "video" ? <Video className="h-5 w-5" /> : <PhoneIncoming className="h-5 w-5" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold capitalize">
                Incoming {activeRing.call_type} Call
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {visitorName} • {propertyLabel}{entranceLabel ? ` (${entranceLabel})` : ""}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => navigate(`/dashboard/calls?accept=${activeRing.id}`)}
            >
              <Phone className="h-4 w-4" /> Accept
            </Button>
            <Button size="sm" variant="destructive" className="flex-1" onClick={handleDecline}>
              <PhoneOff className="h-4 w-4" /> Decline
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
