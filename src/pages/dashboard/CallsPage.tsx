import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Phone, PhoneIncoming, PhoneOff, Video, Volume2 } from "lucide-react";
import { stopIncomingRingtone, subscribeRingtoneBlocked, unlockCallSound } from "@/utils/ringtone";
import { getSupabaseClient } from "@/services/supabase/client";
import { env } from "@/lib/env";
import { useAuthStore } from "@/stores/authStore";
import type { CallRecord } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CallPanel } from "@/components/calling/CallPanel";
import { useWebRTCCall } from "@/hooks/useWebRTCCall";
import { EmptyState, PageMeta } from "@/components/common/ErrorBoundary";
import { formatDurationSeconds, formatRelativeTime } from "@/utils/format";

interface CallRow extends CallRecord {
  properties?: { name: string } | null;
  qr_codes?: { label: string } | null;
  visitor_sessions?: {
    visitor_details?: { full_name: string } | null;
  } | null;
}

function isCallRingTimedOut(c: CallRecord, nowMs: number): boolean {
  if (!["requesting", "ringing"].includes(c.status)) return false;
  if (new Date(c.expires_at).getTime() <= nowMs) return true;
  const startedMs = new Date(c.ringing_started_at || c.created_at).getTime();
  const timeoutMs = ((c.ring_timeout_seconds || 45) + 3) * 1000;
  return !Number.isNaN(startedMs) && nowMs - startedMs > timeoutMs;
}

function getEffectiveCallStatus(c: CallRecord, nowMs: number): CallRecord["status"] {
  return isCallRingTimedOut(c, nowMs) ? "missed" : c.status;
}

function formatCallStatusLabel(status: CallRecord["status"]): string {
  switch (status) {
    case "missed":
    case "expired":
      return "Not Answered";
    case "rejected":
      return "Declined";
    case "cancelled":
      return "Cancelled";
    case "ringing":
    case "requesting":
      return "Ringing";
    case "accepted":
    case "connecting":
      return "Connecting";
    case "reconnecting":
      return "Reconnecting";
    case "connected":
      return "Connected";
    case "ended":
      return "Ended";
    case "failed":
      return "Failed";
    default:
      return status;
  }
}

export function CallsPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const autoAcceptedRef = useRef<string | null>(null);
  const expiredMarkedRef = useRef<Set<string>>(new Set());
  const [soundBlocked, setSoundBlocked] = useState(false);
  const acceptId = searchParams.get("accept");

  useEffect(() => {
    return subscribeRingtoneBlocked(setSoundBlocked);
  }, []);

  const { data: calls = [] } = useQuery({
    queryKey: ["calls", user?.id],
    enabled: Boolean(user),
    refetchInterval: 5000,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("calls")
        .select("*, properties(name), qr_codes(label), visitor_sessions(visitor_details(full_name))")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as CallRow[];
    },
  });

  const callHook = useWebRTCCall({
    userId: user?.id,
    role: "member",
    onCallEnded: () => {
      queryClient.invalidateQueries({ queryKey: ["calls"] });
      queryClient.invalidateQueries({ queryKey: ["incoming-calls-global"] });
    },
  });

  useEffect(() => {
    const supabase = getSupabaseClient();
    const ch = supabase
      .channel("dashboard-calls-listener")
      .on("postgres_changes", { event: "*", schema: "public", table: "calls" }, () => {
        queryClient.invalidateQueries({ queryKey: ["calls"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [queryClient]);

  const callsEnabled = env.enableAudioCalls || env.enableVideoCalls;
  const nowMs = Date.now();
  const incomingCalls = callsEnabled
    ? calls.filter((c) => ["requesting", "ringing"].includes(c.status) && !isCallRingTimedOut(c, nowMs))
    : [];

  // Auto-mark stale unanswered ringing calls as missed in DB (e.g. if visitor closed browser mid-ring)
  useEffect(() => {
    const stale = calls.filter((c) => isCallRingTimedOut(c, Date.now()) && !expiredMarkedRef.current.has(c.id));
    if (stale.length === 0) return;
    const supabase = getSupabaseClient();
    stale.forEach((c) => {
      expiredMarkedRef.current.add(c.id);
      supabase
        .rpc("update_call_state", { p_call_id: c.id, p_new_status: "missed", p_reason: "ring_timeout" })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ["calls"] });
          queryClient.invalidateQueries({ queryKey: ["incoming-calls-global"] });
        });
    });
  }, [calls, queryClient]);

  useEffect(() => {
    if (!acceptId || callHook.callState !== "idle" || autoAcceptedRef.current === acceptId) return;
    const match = incomingCalls.find((c) => c.id === acceptId);
    if (!match) return;
    autoAcceptedRef.current = acceptId;
    setSearchParams({}, { replace: true });
    callHook.acceptIncomingCall(match);
  }, [acceptId, callHook, incomingCalls, setSearchParams]);

  return (
    <div className="space-y-6">
      <PageMeta title="Live & Recent Calls" noIndex />
      <div>
        <h1 className="text-2xl font-bold">Audio & Video Calls</h1>
        <p className="text-sm text-muted-foreground">
          Answer live browser-to-browser WebRTC calls. Only one authorized member can accept each incoming call.
        </p>
      </div>

      {!callsEnabled && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          Live audio and video calling is currently disabled. Visitors can still ring the doorbell, chat, and send recorded voice, video, and photo messages. You can re-enable live calls later by setting{" "}
          <code>VITE_ENABLE_AUDIO_CALLS=true</code> and <code>VITE_ENABLE_VIDEO_CALLS=true</code> (and enabling them in database{" "}
          <code>system_settings.features</code>).
        </Card>
      )}

      {/* Active Call UI */}
      <CallPanel
        callState={callHook.callState}
        callType={callHook.activeCall?.call_type || "audio"}
        localStream={callHook.localStream}
        remoteStream={callHook.remoteStream}
        isMuted={callHook.isMuted}
        isCameraOff={callHook.isCameraOff}
        elapsedSeconds={callHook.elapsedSeconds}
        networkQuality={callHook.networkQuality}
        errorMessage={callHook.errorMessage}
        onToggleMute={callHook.toggleMute}
        onToggleCamera={callHook.toggleCamera}
        onSwitchCamera={callHook.switchCamera}
        onHangup={callHook.hangupCall}
        onDismiss={callHook.resetCallState}
      />

      {/* Incoming Ringing Calls */}
      {incomingCalls.length > 0 && callHook.callState === "idle" && (
        <div className="space-y-3">
          {soundBlocked && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              <span>Browser paused ringtone playback before interaction.</span>
              <Button size="sm" variant="secondary" onClick={() => unlockCallSound()}>
                <Volume2 className="h-4 w-4" /> Enable Ringtone Sound
              </Button>
            </div>
          )}
          {incomingCalls.map((c) => (
            <Card key={c.id} className="border-primary bg-primary/5">
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground animate-pulse">
                    {c.call_type === "video" ? <Video className="h-5 w-5" /> : <PhoneIncoming className="h-5 w-5" />}
                  </div>
                  <div>
                    <p className="font-semibold capitalize">
                      Incoming {c.call_type} Call — {c.visitor_sessions?.visitor_details?.full_name || "Visitor"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {c.properties?.name}{c.qr_codes?.label ? ` (${c.qr_codes.label})` : ""} • Started {formatRelativeTime(c.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      stopIncomingRingtone();
                      unlockCallSound();
                      callHook.acceptIncomingCall(c);
                    }}
                  >
                    <Phone className="h-4 w-4" /> Accept Call
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      stopIncomingRingtone();
                      callHook.rejectIncomingCall(c.id);
                    }}
                  >
                    <PhoneOff className="h-4 w-4" /> Decline
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Call History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Call History</CardTitle>
          <CardDescription>Recent audio and video call attempts across your properties</CardDescription>
        </CardHeader>
        <CardContent>
          {calls.length === 0 ? (
            <EmptyState icon={Phone} title="No calls yet" description="Incoming visitor WebRTC calls and call history will appear here." />
          ) : (
            <div className="space-y-2">
              {calls.map((c) => {
                const effectiveStatus = getEffectiveCallStatus(c, nowMs);
                return (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                  <div className="flex items-center gap-2.5">
                    {c.call_type === "video" ? <Video className="h-4 w-4 text-primary" /> : <Phone className="h-4 w-4 text-primary" />}
                    <div>
                      <p className="font-medium capitalize">
                        {c.call_type} Call — {c.visitor_sessions?.visitor_details?.full_name || "Visitor"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {c.properties?.name ? `${c.properties.name} • ` : ""}{new Date(c.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {c.duration_seconds > 0 && (
                      <span className="font-mono text-xs text-muted-foreground">{formatDurationSeconds(c.duration_seconds)}</span>
                    )}
                    <Badge variant={effectiveStatus === "ended" || effectiveStatus === "connected" ? "success" : effectiveStatus === "missed" || effectiveStatus === "failed" || effectiveStatus === "rejected" || effectiveStatus === "expired" ? "destructive" : "secondary"}>
                      {formatCallStatusLabel(effectiveStatus)}
                    </Badge>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
