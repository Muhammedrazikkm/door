import { useCallback, useEffect, useRef, useState } from "react";
import { FREE_STUN_SERVERS } from "@/constants/limits";
import { env } from "@/lib/env";
import { getSupabaseClient } from "@/services/supabase/client";
import { toast } from "@/stores/toastStore";
import type { CallRecord, CallType } from "@/types/database";
import type { CallMachineState } from "@/types/app";
import { canTransitionCallState, isTerminalCallState } from "@/services/webrtc/callStateMachine";
import { unlockCallSound } from "@/utils/ringtone";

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
  const connectWatchdogRef = useRef<number | null>(null);
  const lastIceRestartRef = useRef<number>(0);
  const hasTurnServerRef = useRef<boolean>(false);
  const onCallEndedRef = useRef(onCallEnded);
  const processedSignalIdsRef = useRef<Set<string>>(new Set());
  const channelRef = useRef<ReturnType<ReturnType<typeof getSupabaseClient>["channel"]> | null>(null);

  useEffect(() => {
    onCallEndedRef.current = onCallEnded;
  }, [onCallEnded]);

  const transitionTo = useCallback((next: CallMachineState) => {
    setCallState((prev) => (canTransitionCallState(prev, next) ? next : prev));
  }, []);

  const stopAllMediaAndTimers = useCallback(() => {
    if (ringTimerRef.current) window.clearTimeout(ringTimerRef.current);
    if (maxTimerRef.current) window.clearTimeout(maxTimerRef.current);
    if (durationTickRef.current) window.clearInterval(durationTickRef.current);
    if (iceRestartTimerRef.current) window.clearTimeout(iceRestartTimerRef.current);
    if (connectWatchdogRef.current) window.clearTimeout(connectWatchdogRef.current);
    ringTimerRef.current = null;
    maxTimerRef.current = null;
    durationTickRef.current = null;
    iceRestartTimerRef.current = null;
    connectWatchdogRef.current = null;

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
    processedSignalIdsRef.current.clear();
  }, []);

  const acquireMedia = useCallback(async (type: CallType, facing: "user" | "environment" = "user") => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Your browser does not support live audio/video capture.");
    }
    const audioConstraint = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    let stream: MediaStream;
    if (type === "video") {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraint,
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: facing },
        });
      } catch {
        try {
          // Retry with unconstrained video in case device rejected ideal/facingMode
          stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: true });
        } catch {
          // Fallback to audio-only if device has no camera or camera is in use
          stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
          toast({ title: "Camera unavailable", description: "Continuing call with audio only.", variant: "warning" });
        }
      }
    } else {
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
    }
    localStreamRef.current = stream;
    setLocalStream(stream);
    setIsMuted(false);
    setIsCameraOff(stream.getVideoTracks().length === 0);
    return stream;
  }, []);

  const sendSignal = useCallback(
    async (callId: string, signalType: "offer" | "answer" | "ice_candidate" | "ice_restart" | "hangup", payload: unknown) => {
      if (!userId) return;
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("call_signaling")
        .insert({
          call_id: callId,
          sender_user_id: userId,
          signal_type: signalType,
          payload,
        })
        .select("id")
        .maybeSingle();

      if (!error) {
        channelRef.current?.send({
          type: "broadcast",
          event: "signal",
          payload: {
            id: data?.id,
            sender_user_id: userId,
            signal_type: signalType,
            payload,
          },
        });
      }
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
    (callId: string, stream: MediaStream, iceServers: RTCIceServer[] = FREE_STUN_SERVERS, callType: CallType = "audio") => {
      hasTurnServerRef.current = iceServers.some((s) => {
        const list = Array.isArray(s.urls) ? s.urls : [s.urls];
        return list.some((u) => typeof u === "string" && /^turns?:/i.test(u));
      });
      const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 4 });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      // Ensure video m-line is still negotiated even if this side has no camera
      if (callType === "video" && stream.getVideoTracks().length === 0) {
        pc.addTransceiver("video", { direction: "recvonly" });
      }

      const inbound = new MediaStream();
      setRemoteStream(inbound);

      pc.ontrack = (event) => {
        const tracks = event.streams[0]?.getTracks() ?? [event.track];
        tracks.forEach((t) => {
          if (t && !inbound.getTracks().some((existing) => existing.id === t.id)) {
            inbound.addTrack(t);
            t.onunmute = () => {
              setRemoteStream(new MediaStream(inbound.getTracks()));
            };
          }
        });
        setRemoteStream(new MediaStream(inbound.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal(callId, "ice_candidate", event.candidate.toJSON());
        }
      };

      let connectedMarked = false;
      const markConnected = async () => {
        if (iceRestartTimerRef.current) {
          window.clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = null;
        }
        if (connectWatchdogRef.current) {
          window.clearTimeout(connectWatchdogRef.current);
          connectWatchdogRef.current = null;
        }
        transitionTo("connected");
        setNetworkQuality("good");
        if (ringTimerRef.current) {
          window.clearTimeout(ringTimerRef.current);
          ringTimerRef.current = null;
        }
        if (!connectedMarked) {
          connectedMarked = true;
          const supabase = getSupabaseClient();
          await supabase.rpc("update_call_state", { p_call_id: callId, p_new_status: "connected" });
        }

        if (!durationTickRef.current) {
          const started = Date.now();
          durationTickRef.current = window.setInterval(() => {
            setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
          }, 1000);
        }
      };

      pc.oniceconnectionstatechange = async () => {
        const state = pc.iceConnectionState;
        if (state === "checking") {
          transitionTo("connecting");
          if (!connectWatchdogRef.current) {
            connectWatchdogRef.current = window.setTimeout(async () => {
              if (pcRef.current === pc && !["connected", "completed"].includes(pc.iceConnectionState)) {
                const mode = hasTurnServerRef.current ? "STUN+TURN" : "STUN-only (TURN not active)";
                const sigInfo = `signaling=${pc.signalingState}, ice=${pc.iceConnectionState}`;
                transitionTo("failed");
                setErrorMessage(
                  `Connection timed out (${mode}, ${sigInfo}). Please ensure TURN is configured or send a recorded voice/video message.`
                );
                const supabase = getSupabaseClient();
                await supabase.rpc("update_call_state", { p_call_id: callId, p_new_status: "failed", p_reason: "connect_timeout" });
                stopAllMediaAndTimers();
                onCallEndedRef.current?.("failed", "connect_timeout");
              }
            }, 25_000);
          }
        } else if (state === "connected" || state === "completed") {
          await markConnected();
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
          onCallEndedRef.current?.("failed", "ice_failed");
        }
      };

      pc.onconnectionstatechange = async () => {
        if (pc.connectionState === "connected") {
          await markConnected();
        }
      };

      return pc;
    },
    [role, sendSignal, stopAllMediaAndTimers, transitionTo]
  );

  // Visitor starts a call
  const startOutgoingCall = useCallback(
    async (sessionId: string, callType: CallType) => {
      unlockCallSound();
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
        createPeerConnection(call.id, stream, iceServers, callType);
        setActiveCall(call);
        transitionTo("ringing");

        ringTimerRef.current = window.setTimeout(async () => {
          if (callIdRef.current === call.id) {
            await supabase.rpc("update_call_state", { p_call_id: call.id, p_new_status: "missed", p_reason: "ring_timeout" });
            transitionTo("missed");
            stopAllMediaAndTimers();
            onCallEndedRef.current?.("missed", "ring_timeout");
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
      unlockCallSound();
      setErrorMessage(null);
      setElapsedSeconds(0);
      setActiveCall(call);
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
        const pc = createPeerConnection(updatedCall.id, stream, iceServers, updatedCall.call_type);
        setActiveCall(updatedCall);
        transitionTo("connecting");

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal(updatedCall.id, "offer", offer);
      } catch (err) {
        stopAllMediaAndTimers();
        const msg = err instanceof Error ? err.message : "Failed to answer call";
        setErrorMessage(msg);
        transitionTo("failed");
        toast({ title: "Could not accept call", description: msg, variant: "destructive" });
        onCallEndedRef.current?.("failed", msg);
      }
    },
    [acquireMedia, createPeerConnection, facingMode, resolveIceServers, sendSignal, stopAllMediaAndTimers, transitionTo]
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
      onCallEndedRef.current?.("rejected", "declined");
    },
    [stopAllMediaAndTimers]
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

  // Subscribe to call status updates & signaling messages for active call (with initial catch-up + fallback poll)
  useEffect(() => {
    const callId = activeCall?.id;
    if (!callId || !userId) return;

    let active = true;
    const supabase = getSupabaseClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let pollId: number | null = null;

    const handleSignal = async (sig: {
      id?: string;
      sender_user_id: string;
      signal_type: string;
      payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
    }) => {
      if (!active || sig.sender_user_id === userId) return;
      if (sig.id) {
        if (processedSignalIdsRef.current.has(sig.id)) return;
        processedSignalIdsRef.current.add(sig.id);
      }

      const pc = pcRef.current;
      if (!pc) return;

      try {
        if ((sig.signal_type === "offer" || sig.signal_type === "ice_restart") && role === "visitor") {
          if (ringTimerRef.current) {
            window.clearTimeout(ringTimerRef.current);
            ringTimerRef.current = null;
          }
          if (sig.signal_type === "offer" && pc.signalingState !== "stable" && pc.remoteDescription) {
            return;
          }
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
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
            for (const c of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(c));
            }
            pendingIceRef.current = [];
          }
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
      } catch {
        // Ignore duplicate/out-of-order signaling state errors
      }
    };

    const syncPendingCallAndSignals = async () => {
      if (!active) return;
      const [callRes, sigRes] = await Promise.all([
        supabase.from("calls").select("*").eq("id", callId).maybeSingle(),
        supabase.from("call_signaling").select("*").eq("call_id", callId).order("created_at", { ascending: true }),
      ]);

      if (!active) return;
      if (callRes.data) {
        const updated = callRes.data as CallRecord;
        if (!["requesting", "ringing"].includes(updated.status) && ringTimerRef.current) {
          window.clearTimeout(ringTimerRef.current);
          ringTimerRef.current = null;
        }
        setActiveCall(updated);
        transitionTo(updated.status);
        if (isTerminalCallState(updated.status)) {
          stopAllMediaAndTimers();
          onCallEndedRef.current?.(updated.status, updated.end_reason ?? undefined);
          return;
        }
      }

      const signals = (sigRes.data ?? []) as Array<{
        id: string;
        sender_user_id: string;
        signal_type: string;
        payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
      }>;
      for (const sig of signals) {
        await handleSignal(sig);
      }
    };

    const setupSubscription = async () => {
      const { data: sessData } = await supabase.auth.getSession();
      if (sessData.session?.access_token) {
        supabase.realtime.setAuth(sessData.session.access_token);
      }
      if (!active) return;

      channel = supabase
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
              onCallEndedRef.current?.(updated.status, updated.end_reason ?? undefined);
            }
          }
        )
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "call_signaling", filter: `call_id=eq.${callId}` },
          async (payload) => {
            await handleSignal(
              payload.new as {
                id?: string;
                sender_user_id: string;
                signal_type: string;
                payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
              }
            );
          }
        )
        .on("broadcast", { event: "signal" }, async (msg) => {
          if (msg.payload) {
            await handleSignal(
              msg.payload as {
                id?: string;
                sender_user_id: string;
                signal_type: string;
                payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
              }
            );
          }
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            syncPendingCallAndSignals();
          }
        });

      channelRef.current = channel;
      await syncPendingCallAndSignals();
      pollId = window.setInterval(syncPendingCallAndSignals, 1500);
    };

    setupSubscription();

    return () => {
      active = false;
      channelRef.current = null;
      if (pollId !== null) window.clearInterval(pollId);
      if (channel) supabase.removeChannel(channel);
    };
  }, [activeCall?.id, role, sendSignal, stopAllMediaAndTimers, transitionTo, userId]);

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
