import { useCallback, useEffect, useRef, useState } from "react";
import { FREE_STUN_SERVERS } from "@/constants/limits";
import { env } from "@/lib/env";
import { getSupabaseClient } from "@/services/supabase/client";
import { toast } from "@/stores/toastStore";
import type { CallRecord, CallType } from "@/types/database";
import type { CallMachineState } from "@/types/app";
import { canTransitionCallState, isTerminalCallState } from "@/services/webrtc/callStateMachine";

interface UseWebRTCCallOptions {
  userId: string | undefined;
  role: "visitor" | "member";
  onCallEnded?: (finalState: CallMachineState, reason?: string) => void;
}

export function useWebRTCCall({ userId, role, onCallEnded }: UseWebRTCCallOptions) {
  const [callState, setCallState] = useState<CallMachineState>("idle");
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [networkQuality, setNetworkQuality] = useState<"good" | "fair" | "poor" | "unknown">("unknown");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callIdRef = useRef<string | null>(null);
  const ringTimerRef = useRef<number | null>(null);
  const maxTimerRef = useRef<number | null>(null);
  const durationTickRef = useRef<number | null>(null);
  const iceRestartTimerRef = useRef<number | null>(null);
  const lastIceRestartRef = useRef<number>(0);

  const transitionTo = useCallback((next: CallMachineState) => {
    setCallState((prev) => (canTransitionCallState(prev, next) ? next : prev));
  }, []);

  const stopAllMediaAndTimers = useCallback(() => {
    if (ringTimerRef.current) window.clearTimeout(ringTimerRef.current);
    if (maxTimerRef.current) window.clearTimeout(maxTimerRef.current);
    if (durationTickRef.current) window.clearInterval(durationTickRef.current);
    if (iceRestartTimerRef.current) window.clearTimeout(iceRestartTimerRef.current);
    ringTimerRef.current = null;
    maxTimerRef.current = null;
    durationTickRef.current = null;
    iceRestartTimerRef.current = null;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);

    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingIceRef.current = [];
  }, []);

  const acquireMedia = useCallback(async (type: CallType, facing: "user" | "environment" = "user") => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Your browser does not support live audio/video capture.");
    }
    const constraints: MediaStreamConstraints = {
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video:
        type === "video"
          ? { width: { ideal: 640, max: 854 }, height: { ideal: 480, max: 480 }, facingMode: facing }
          : false,
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    localStreamRef.current = stream;
    setLocalStream(stream);
    setIsMuted(false);
    setIsCameraOff(false);
    return stream;
  }, []);

  const sendSignal = useCallback(
    async (callId: string, signalType: "offer" | "answer" | "ice_candidate" | "ice_restart" | "hangup", payload: unknown) => {
      if (!userId) return;
      const supabase = getSupabaseClient();
      await supabase.from("call_signaling").insert({
        call_id: callId,
        sender_user_id: userId,
        signal_type: signalType,
        payload,
      });
    },
    [userId]
  );

  const resolveIceServers = useCallback(async (): Promise<RTCIceServer[]> => {
    if (!env.enableTurn) {
      return FREE_STUN_SERVERS;
    }

    const fallbackIceServers: RTCIceServer[] = [...FREE_STUN_SERVERS];
    if (env.turnUrls && env.turnUsername && env.turnCredential) {
      const urls = env.turnUrls.split(",").map((u) => u.trim()).filter(Boolean);
      if (urls.length > 0) {
        fallbackIceServers.push({
          urls,
          username: env.turnUsername,
          credential: env.turnCredential,
        });
      }
    }

    if (!env.supabaseUrl || !env.supabaseKey) {
      return fallbackIceServers;
    }
    try {
      const supabase = getSupabaseClient();
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return fallbackIceServers;

      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${env.supabaseUrl}/functions/v1/get-ice-servers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: env.supabaseKey,
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) return fallbackIceServers;

      const json = (await res.json()) as { iceServers?: RTCIceServer[]; turnProvider?: string };
      if (Array.isArray(json.iceServers) && json.iceServers.length > 0) {
        if (json.turnProvider && json.turnProvider !== "none") {
          return json.iceServers;
        }
        if (fallbackIceServers.length > FREE_STUN_SERVERS.length) {
          return fallbackIceServers;
        }
        return json.iceServers;
      }
    } catch {
      // Fallback gracefully to configured TURN / STUN
    }
    return fallbackIceServers;
  }, []);

  const createPeerConnection = useCallback(
    (callId: string, stream: MediaStream, iceServers: RTCIceServer[] = FREE_STUN_SERVERS) => {
      const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 4 });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const inbound = new MediaStream();
      setRemoteStream(inbound);

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((t) => inbound.addTrack(t));
        setRemoteStream(new MediaStream(inbound.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal(callId, "ice_candidate", event.candidate.toJSON());
        }
      };

      pc.oniceconnectionstatechange = async () => {
        const state = pc.iceConnectionState;
        if (state === "checking") {
          transitionTo("connecting");
        } else if (state === "connected" || state === "completed") {
          if (iceRestartTimerRef.current) {
            window.clearTimeout(iceRestartTimerRef.current);
            iceRestartTimerRef.current = null;
          }
          transitionTo("connected");
          setNetworkQuality("good");
          if (ringTimerRef.current) window.clearTimeout(ringTimerRef.current);
          const supabase = getSupabaseClient();
          await supabase.rpc("update_call_state", { p_call_id: callId, p_new_status: "connected" });

          if (!durationTickRef.current) {
            const started = Date.now();
            durationTickRef.current = window.setInterval(() => {
              setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
            }, 1000);
          }
        } else if (state === "disconnected") {
          transitionTo("reconnecting");
          setNetworkQuality("poor");
          if (role === "member" && Date.now() - lastIceRestartRef.current > 5000) {
            if (iceRestartTimerRef.current) window.clearTimeout(iceRestartTimerRef.current);
            iceRestartTimerRef.current = window.setTimeout(async () => {
              if (pcRef.current === pc && pc.iceConnectionState === "disconnected") {
                try {
                  lastIceRestartRef.current = Date.now();
                  pc.restartIce?.();
                  const offer = await pc.createOffer({ iceRestart: true });
                  await pc.setLocalDescription(offer);
                  await sendSignal(callId, "ice_restart", offer);
                } catch {
                  // Ignore transient ICE restart failure
                }
              }
            }, 1500);
          }
        } else if (state === "failed") {
          transitionTo("failed");
          setErrorMessage(
            "Live WebRTC connection could not be established across these networks. Please send a recorded voice message or text chat."
          );
          const supabase = getSupabaseClient();
          await supabase.rpc("update_call_state", { p_call_id: callId, p_new_status: "failed", p_reason: "ice_failed" });
          stopAllMediaAndTimers();
          onCallEnded?.("failed", "ice_failed");
        }
      };

      return pc;
    },
    [onCallEnded, role, sendSignal, stopAllMediaAndTimers, transitionTo]
  );

  // Visitor starts a call
  const startOutgoingCall = useCallback(
    async (sessionId: string, callType: CallType) => {
      setErrorMessage(null);
      setElapsedSeconds(0);
      transitionTo("requesting");
      try {
        const [stream, iceServers] = await Promise.all([
          acquireMedia(callType, facingMode),
          resolveIceServers(),
        ]);
        const supabase = getSupabaseClient();
        const { data: callData, error } = await supabase.rpc("create_call_request", {
          p_session_id: sessionId,
          p_call_type: callType,
        });
        if (error) throw new Error(error.message);

        const call = callData as CallRecord;
        callIdRef.current = call.id;
        setActiveCall(call);
        transitionTo("ringing");

        createPeerConnection(call.id, stream, iceServers);

        ringTimerRef.current = window.setTimeout(async () => {
          if (callIdRef.current === call.id) {
            await supabase.rpc("update_call_state", { p_call_id: call.id, p_new_status: "missed", p_reason: "ring_timeout" });
            transitionTo("missed");
            stopAllMediaAndTimers();
            onCallEnded?.("missed", "ring_timeout");
          }
        }, (call.ring_timeout_seconds || 45) * 1000);

        maxTimerRef.current = window.setTimeout(async () => {
          if (callIdRef.current === call.id) {
            await supabase.rpc("update_call_state", { p_call_id: call.id, p_new_status: "ended", p_reason: "max_duration" });
            transitionTo("ended");
            stopAllMediaAndTimers();
          }
        }, (call.max_duration_seconds || 600) * 1000);
      } catch (err) {
        stopAllMediaAndTimers();
        const msg = err instanceof Error ? err.message : "Could not start call";
        setErrorMessage(msg);
        transitionTo("failed");
      }
    },
    [acquireMedia, createPeerConnection, facingMode, onCallEnded, resolveIceServers, stopAllMediaAndTimers, transitionTo]
  );

  // Homeowner / member accepts an incoming call atomically
  const acceptIncomingCall = useCallback(
    async (call: CallRecord) => {
      setErrorMessage(null);
      setElapsedSeconds(0);
      transitionTo("accepted");
      try {
        const [stream, iceServers] = await Promise.all([
          acquireMedia(call.call_type, facingMode),
          resolveIceServers(),
        ]);
        const supabase = getSupabaseClient();
        const { data: accepted, error } = await supabase.rpc("accept_call_atomically", { p_call_id: call.id });
        if (error) throw new Error(error.message);

        const updatedCall = accepted as CallRecord;
        callIdRef.current = updatedCall.id;
        setActiveCall(updatedCall);
        transitionTo("connecting");

        const pc = createPeerConnection(updatedCall.id, stream, iceServers);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal(updatedCall.id, "offer", offer);
      } catch (err) {
        stopAllMediaAndTimers();
        const msg = err instanceof Error ? err.message : "Failed to answer call";
        setErrorMessage(msg);
        transitionTo("failed");
        toast({ title: "Could not accept call", description: msg, variant: "destructive" });
        onCallEnded?.("failed", msg);
      }
    },
    [acquireMedia, createPeerConnection, facingMode, onCallEnded, resolveIceServers, sendSignal, stopAllMediaAndTimers, transitionTo]
  );

  const rejectIncomingCall = useCallback(
    async (callId: string) => {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc("update_call_state", {
        p_call_id: callId,
        p_new_status: "rejected",
        p_reason: "declined",
      });
      stopAllMediaAndTimers();
      callIdRef.current = null;
      setActiveCall(null);
      setCallState("idle");
      if (error) {
        toast({ title: "Could not decline call", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Call declined" });
      }
      onCallEnded?.("rejected", "declined");
    },
    [onCallEnded, stopAllMediaAndTimers]
  );

  const hangupCall = useCallback(async () => {
    const id = callIdRef.current;
    if (id) {
      const supabase = getSupabaseClient();
      const targetStatus = callState === "ringing" || callState === "requesting" ? "cancelled" : "ended";
      await sendSignal(id, "hangup", {});
      await supabase.rpc("update_call_state", { p_call_id: id, p_new_status: targetStatus, p_reason: "user_hangup" });
      transitionTo(targetStatus);
    }
    stopAllMediaAndTimers();
    callIdRef.current = null;
    setActiveCall(null);
  }, [callState, sendSignal, stopAllMediaAndTimers, transitionTo]);

  const toggleMute = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    tracks.forEach((t) => {
      t.enabled = !t.enabled;
    });
    setIsMuted((m) => !m);
  }, []);

  const toggleCamera = useCallback(() => {
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    tracks.forEach((t) => {
      t.enabled = !t.enabled;
    });
    setIsCameraOff((c) => !c);
  }, []);

  const switchCamera = useCallback(async () => {
    if (!localStreamRef.current || !pcRef.current) return;
    const nextFacing = facingMode === "user" ? "environment" : "user";
    const newVideoStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: nextFacing },
    });
    const newTrack = newVideoStream.getVideoTracks()[0];
    const sender = pcRef.current.getSenders().find((s) => s.track?.kind === "video");
    if (sender && newTrack) {
      await sender.replaceTrack(newTrack);
    }
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.stop();
      localStreamRef.current?.removeTrack(t);
    });
    if (newTrack) {
      localStreamRef.current.addTrack(newTrack);
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      setFacingMode(nextFacing);
    }
  }, [facingMode]);

  const resetCallState = useCallback(() => {
    stopAllMediaAndTimers();
    callIdRef.current = null;
    setActiveCall(null);
    setErrorMessage(null);
    setElapsedSeconds(0);
    setCallState("idle");
  }, [stopAllMediaAndTimers]);

  // Subscribe to call status updates & signaling messages for active call
  useEffect(() => {
    const callId = activeCall?.id;
    if (!callId || !userId) return;

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`call-${callId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "calls", filter: `id=eq.${callId}` },
        (payload) => {
          const updated = payload.new as CallRecord;
          setActiveCall(updated);
          transitionTo(updated.status);
          if (isTerminalCallState(updated.status)) {
            stopAllMediaAndTimers();
            onCallEnded?.(updated.status, updated.end_reason ?? undefined);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "call_signaling", filter: `call_id=eq.${callId}` },
        async (payload) => {
          const sig = payload.new as {
            sender_user_id: string;
            signal_type: string;
            payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
          };
          if (sig.sender_user_id === userId) return;
          const pc = pcRef.current;
          if (!pc) return;

          if ((sig.signal_type === "offer" || sig.signal_type === "ice_restart") && role === "visitor") {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
            for (const c of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(c));
            }
            pendingIceRef.current = [];
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendSignal(callId, "answer", answer);
            transitionTo("connecting");
          } else if (sig.signal_type === "answer" && role === "member") {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
            for (const c of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(c));
            }
            pendingIceRef.current = [];
          } else if (sig.signal_type === "ice_candidate") {
            const candidate = sig.payload as RTCIceCandidateInit;
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } else {
              pendingIceRef.current.push(candidate);
            }
          } else if (sig.signal_type === "hangup") {
            stopAllMediaAndTimers();
            transitionTo("ended");
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeCall?.id, onCallEnded, role, sendSignal, stopAllMediaAndTimers, transitionTo, userId]);

  // Clean up media tracks if component unmounts or page closes
  useEffect(() => {
    const onUnload = () => {
      stopAllMediaAndTimers();
    };
    window.addEventListener("pagehide", onUnload);
    return () => {
      window.removeEventListener("pagehide", onUnload);
      stopAllMediaAndTimers();
    };
  }, [stopAllMediaAndTimers]);

  return {
    callState,
    activeCall,
    localStream,
    remoteStream,
    isMuted,
    isCameraOff,
    elapsedSeconds,
    networkQuality,
    errorMessage,
    startOutgoingCall,
    acceptIncomingCall,
    rejectIncomingCall,
    hangupCall,
    toggleMute,
    toggleCamera,
    switchCamera,
    resetCallState,
  };
}
