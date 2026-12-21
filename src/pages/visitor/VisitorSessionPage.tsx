import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  BellRing,
  Camera,
  CheckCircle2,
  Flag,
  LogOut,
  Mic,
  Package,
  Phone,
  QrCode,
  Video,
} from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { useAuthStore } from "@/stores/authStore";
import { DELIVERY_TYPES } from "@/constants/limits";
import { env } from "@/lib/env";
import type { PublicQrResolution } from "@/types/app";
import type {
  Conversation,
  DeliveryRequest,
  DeliveryType,
  DoorbellEvent,
  VisitorDetails,
  VisitorSession,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConversationThread } from "@/components/messaging/ConversationThread";
import { PhotoCaptureDialog, VideoRecorderDialog, VoiceRecorderDialog } from "@/components/media/MediaRecorders";
import { CallPanel } from "@/components/calling/CallPanel";
import { useWebRTCCall } from "@/hooks/useWebRTCCall";
import { LanguageSwitcher, ThemeToggle } from "@/components/common/CommonControls";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { toast } from "@/stores/toastStore";

export function VisitorSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [abuseOpen, setAbuseOpen] = useState(false);
  const [ringCooldown, setRingCooldown] = useState(0);

  // Delivery state
  const [delType, setDelType] = useState<DeliveryType>("parcel");
  const [delCompany, setDelCompany] = useState("");
  const [delTrack, setDelTrack] = useState("");
  const [delDesc, setDelDesc] = useState("");

  // Abuse report state
  const [abuseDesc, setAbuseDesc] = useState("");

  const cachedQrMeta: PublicQrResolution | null = (() => {
    try {
      const raw = sessionId ? sessionStorage.getItem(`nestdoor_qr_${sessionId}`) : null;
      return raw ? (JSON.parse(raw) as PublicQrResolution) : null;
    } catch {
      return null;
    }
  })();

  const { data, isLoading, error } = useQuery({
    queryKey: ["visitor-session", sessionId],
    enabled: Boolean(sessionId && user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const [sessRes, detRes, convRes, doorRes, delivRes] = await Promise.all([
        supabase.from("visitor_sessions").select("*").eq("id", sessionId).single(),
        supabase.from("visitor_details").select("*").eq("session_id", sessionId).single(),
        supabase.from("conversations").select("*").eq("session_id", sessionId).single(),
        supabase.from("doorbell_events").select("*").eq("session_id", sessionId).order("created_at", { ascending: false }).limit(1),
        supabase.from("delivery_requests").select("*").eq("session_id", sessionId).order("created_at", { ascending: false }).limit(1),
      ]);
      if (sessRes.error) throw sessRes.error;
      return {
        session: sessRes.data as VisitorSession,
        details: detRes.data as VisitorDetails,
        conversation: convRes.data as Conversation,
        latestDoorbell: (doorRes.data?.[0] as DoorbellEvent) ?? null,
        latestDelivery: (delivRes.data?.[0] as DeliveryRequest) ?? null,
      };
    },
  });

  const call = useWebRTCCall({
    userId: user?.id,
    role: "visitor",
  });

  // Realtime updates for session/conversation state, doorbell acknowledgement, and delivery instructions
  useEffect(() => {
    if (!sessionId) return;
    const supabase = getSupabaseClient();
    const ch = supabase
      .channel(`visitor-session-${sessionId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "visitor_sessions", filter: `id=eq.${sessionId}` },
        () => queryClient.invalidateQueries({ queryKey: ["visitor-session", sessionId] })
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversations", filter: `session_id=eq.${sessionId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["visitor-session", sessionId] });
          queryClient.invalidateQueries({ queryKey: ["messages"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "doorbell_events", filter: `session_id=eq.${sessionId}` },
        () => queryClient.invalidateQueries({ queryKey: ["visitor-session", sessionId] })
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "delivery_requests", filter: `session_id=eq.${sessionId}` },
        () => queryClient.invalidateQueries({ queryKey: ["visitor-session", sessionId] })
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [queryClient, sessionId]);

  useEffect(() => {
    if (ringCooldown <= 0) return;
    const id = window.setInterval(() => setRingCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(id);
  }, [ringCooldown]);

  const handleRingDoorbell = async () => {
    if (!sessionId || ringCooldown > 0) return;
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc("submit_doorbell_event", {
        p_session_id: sessionId,
        p_idempotency_key: crypto.randomUUID(),
      });
      if (error) throw error;
      setRingCooldown(30);
      toast({ title: "Doorbell rung!", description: "Authorized property members have been notified.", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["visitor-session", sessionId] });
    } catch (err) {
      toast({ title: "Could not ring doorbell", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    }
  };

  const handleSubmitDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId) return;
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc("create_delivery_request", {
        p_session_id: sessionId,
        p_delivery_type: delType,
        p_delivery_company: delCompany || null,
        p_tracking_reference: delTrack || null,
        p_description: delDesc || null,
      });
      if (error) throw error;
      toast({ title: "Delivery notification sent", variant: "success" });
      setDeliveryOpen(false);
      queryClient.invalidateQueries({ queryKey: ["visitor-session", sessionId] });
    } catch (err) {
      toast({ title: "Delivery failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    }
  };

  const handleEndSession = async () => {
    if (!sessionId) return;
    const supabase = getSupabaseClient();
    await call.hangupCall();
    await supabase.from("visitor_sessions").update({ status: "closed", ended_at: new Date().toISOString() }).eq("id", sessionId);
    toast({ title: "Visit session closed" });
    navigate("/");
  };

  const handleReportAbuse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !data) return;
    const supabase = getSupabaseClient();
    await supabase.from("abuse_reports").insert({
      reporter_user_id: user.id,
      reporter_role: "visitor",
      property_id: data.session.property_id,
      qr_code_id: data.session.qr_code_id,
      session_id: data.session.id,
      category: "other",
      description: abuseDesc,
    });
    setAbuseOpen(false);
    setAbuseDesc("");
    toast({ title: "Report submitted", variant: "success" });
  };

  if (isLoading) {
    return <div className="container py-12 text-center text-sm text-muted-foreground">Loading your visitor session...</div>;
  }

  if (error || !data) {
    return (
      <div className="container max-w-md py-16 text-center space-y-3">
        <h1 className="text-xl font-bold">Session Expired or Unavailable</h1>
        <p className="text-sm text-muted-foreground">Please re-scan the property QR code to start a new visit session.</p>
      </div>
    );
  }

  const methods = cachedQrMeta?.methods ?? {
    doorbell: true,
    text: true,
    audio: true,
    video: true,
    voice: true,
    video_message: true,
    photo: true,
    delivery: true,
  };
  const allowAudioCall = methods.audio && env.enableAudioCalls;
  const allowVideoCall = methods.video && env.enableVideoCalls;
  const isExpired =
    data.session.status !== "active" ||
    (data.conversation != null && data.conversation.status !== "open") ||
    new Date(data.session.expires_at).getTime() <= Date.now();

  return (
    <div className="min-h-screen bg-muted/20 pb-10">
      <PageMeta title="Visitor Communication" noIndex />
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-14 items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-primary">
            <QrCode className="h-5 w-5" />
            <span>{cachedQrMeta?.property_display_name || "NestDoor Visitor"}</span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <ThemeToggle />
            <Button size="sm" variant="ghost" onClick={handleEndSession} title={t("visitor.endSession")}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container max-w-2xl space-y-4 py-5">
        {isExpired && (
          <Card className="border-destructive bg-destructive/10 p-4 text-sm text-destructive">
            This visitor session has ended or expired. Scan the entrance QR code again to start a fresh session.
          </Card>
        )}

        {/* Active WebRTC Call Panel */}
        {(allowAudioCall || allowVideoCall || call.callState !== "idle") && (
          <CallPanel
            callState={call.callState}
            callType={call.activeCall?.call_type || "audio"}
            localStream={call.localStream}
            remoteStream={call.remoteStream}
            isMuted={call.isMuted}
            isCameraOff={call.isCameraOff}
            elapsedSeconds={call.elapsedSeconds}
            networkQuality={call.networkQuality}
            errorMessage={call.errorMessage}
            onToggleMute={call.toggleMute}
            onToggleCamera={call.toggleCamera}
            onSwitchCamera={call.switchCamera}
            onHangup={call.hangupCall}
            onDismiss={call.resetCallState}
            onFallbackToVoice={() => {
              call.resetCallState();
              setVoiceOpen(true);
            }}
          />
        )}

        {/* Doorbell & Live Action Grid */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Hi, {data.details?.full_name}</CardTitle>
                <CardDescription>Choose how you would like to reach the resident.</CardDescription>
              </div>
              {data.latestDoorbell && (
                <Badge variant={data.latestDoorbell.status === "acknowledged" ? "success" : "warning"}>
                  Doorbell: {data.latestDoorbell.status}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.latestDoorbell?.status === "acknowledged" && (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Resident acknowledged your doorbell!{" "}
                  {data.latestDoorbell.quick_reply_text ? `"${data.latestDoorbell.quick_reply_text}"` : ""}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {methods.doorbell && (
                <Button size="lg" className="col-span-2 sm:col-span-1" onClick={handleRingDoorbell} disabled={isExpired || ringCooldown > 0}>
                  <BellRing className="h-4 w-4" />
                  {ringCooldown > 0 ? `Wait ${ringCooldown}s` : t("visitor.ringDoorbell")}
                </Button>
              )}
              {allowAudioCall && (
                <Button size="lg" variant="secondary" disabled={isExpired || call.callState !== "idle"} onClick={() => call.startOutgoingCall(data.session.id, "audio")}>
                  <Phone className="h-4 w-4 text-primary" /> {t("visitor.audioCall")}
                </Button>
              )}
              {allowVideoCall && (
                <Button size="lg" variant="secondary" disabled={isExpired || call.callState !== "idle"} onClick={() => call.startOutgoingCall(data.session.id, "video")}>
                  <Video className="h-4 w-4 text-primary" /> {t("visitor.videoCall")}
                </Button>
              )}
              {methods.voice && (
                <Button variant="outline" disabled={isExpired} onClick={() => setVoiceOpen(true)}>
                  <Mic className="h-4 w-4" /> {t("visitor.voiceMessage")}
                </Button>
              )}
              {methods.video_message && (
                <Button variant="outline" disabled={isExpired} onClick={() => setVideoOpen(true)}>
                  <Video className="h-4 w-4" /> {t("visitor.videoMessage")}
                </Button>
              )}
              {methods.photo && (
                <Button variant="outline" disabled={isExpired} onClick={() => setPhotoOpen(true)}>
                  <Camera className="h-4 w-4" /> {t("visitor.sendPhoto")}
                </Button>
              )}
              {methods.delivery && (
                <Button variant="outline" disabled={isExpired} onClick={() => setDeliveryOpen(true)}>
                  <Package className="h-4 w-4" /> {t("visitor.deliveryMode")}
                </Button>
              )}
            </div>

            {data.latestDelivery && (
              <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                <p className="font-semibold">
                  Delivery Status: <span className="uppercase">{data.latestDelivery.status.replace(/_/g, " ")}</span>
                </p>
                {data.latestDelivery.homeowner_instruction && (
                  <p className="mt-1 text-primary">Instruction: {data.latestDelivery.homeowner_instruction}</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Real-Time Chat */}
        {methods.text && user && data.conversation && (
          <ConversationThread
            conversationId={data.conversation.id}
            propertyId={data.session.property_id}
            currentUserId={user.id}
            senderRole="visitor"
            senderDisplayName={data.details?.full_name || "Visitor"}
            disabled={isExpired}
          />
        )}

        <div className="flex justify-between text-xs text-muted-foreground">
          <button type="button" onClick={() => setAbuseOpen(true)} className="flex items-center gap-1 hover:text-destructive">
            <Flag className="h-3.5 w-3.5" /> {t("visitor.reportAbuse")}
          </button>
          <span>Media auto-expires in 7 days</span>
        </div>
      </main>

      {/* Media Modals */}
      {sessionId && (
        <>
          <VoiceRecorderDialog
            open={voiceOpen}
            onOpenChange={setVoiceOpen}
            sessionId={sessionId}
            onUploaded={() => queryClient.invalidateQueries({ queryKey: ["messages", data.conversation.id] })}
          />
          <VideoRecorderDialog
            open={videoOpen}
            onOpenChange={setVideoOpen}
            sessionId={sessionId}
            onUploaded={() => queryClient.invalidateQueries({ queryKey: ["messages", data.conversation.id] })}
          />
          <PhotoCaptureDialog
            open={photoOpen}
            onOpenChange={setPhotoOpen}
            sessionId={sessionId}
            onUploaded={() => queryClient.invalidateQueries({ queryKey: ["messages", data.conversation.id] })}
          />
        </>
      )}

      {/* Delivery Modal */}
      <Dialog open={deliveryOpen} onOpenChange={setDeliveryOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delivery Drop-Off Request</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmitDelivery} className="space-y-3">
            <div>
              <Label>Delivery Type</Label>
              <NativeSelect value={delType} onChange={(e) => setDelType(e.target.value as DeliveryType)} className="mt-1">
                {DELIVERY_TYPES.map((dt) => <option key={dt.value} value={dt.value}>{dt.label}</option>)}
              </NativeSelect>
            </div>
            <div>
              <Label>Delivery Company (Optional)</Label>
              <Input value={delCompany} onChange={(e) => setDelCompany(e.target.value)} placeholder="e.g. DHL, Amazon, Swiggy" className="mt-1" />
            </div>
            <div>
              <Label>Order / Tracking Reference (Optional)</Label>
              <Input value={delTrack} onChange={(e) => setDelTrack(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Note</Label>
              <Textarea value={delDesc} onChange={(e) => setDelDesc(e.target.value)} placeholder="Leaving at gate / need signature" className="mt-1" />
            </div>
            <Button type="submit" className="w-full">Send Delivery Request</Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Report Modal */}
      <Dialog open={abuseOpen} onOpenChange={setAbuseOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Report an Issue</DialogTitle></DialogHeader>
          <form onSubmit={handleReportAbuse} className="space-y-3">
            <Textarea required minLength={5} value={abuseDesc} onChange={(e) => setAbuseDesc(e.target.value)} placeholder="Describe the issue..." />
            <Button type="submit" variant="destructive" className="w-full">Submit Report</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
