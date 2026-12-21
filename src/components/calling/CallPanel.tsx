import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Camera,
  CameraOff,
  Maximize2,
  Mic,
  MicOff,
  PhoneOff,
  PictureInPicture2,
  RefreshCw,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import type { CallMachineState } from "@/types/app";
import type { CallType } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDurationSeconds } from "@/utils/format";
import { toast } from "@/stores/toastStore";
import { startOutgoingRingback, stopOutgoingRingback, unlockCallSound } from "@/utils/ringtone";

interface CallPanelProps {
  callState: CallMachineState;
  callType: CallType;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
  elapsedSeconds: number;
  networkQuality: "good" | "fair" | "poor" | "unknown";
  errorMessage: string | null;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onHangup: () => void;
  onDismiss: () => void;
  onFallbackToVoice?: () => void;
}

export function CallPanel({
  callState,
  callType,
  localStream,
  remoteStream,
  isMuted,
  isCameraOff,
  elapsedSeconds,
  networkQuality,
  errorMessage,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onHangup,
  onDismiss,
  onFallbackToVoice,
}: CallPanelProps) {
  const { t } = useTranslation();
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedSinkIndex, setSelectedSinkIndex] = useState(0);

  const isActive = ["requesting", "ringing", "accepted", "connecting", "connected", "reconnecting"].includes(callState);
  const canSelectSink =
    typeof HTMLMediaElement !== "undefined" &&
    "setSinkId" in HTMLMediaElement.prototype &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.enumerateDevices);

  useEffect(() => {
    if (!isActive || !canSelectSink) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        setAudioOutputs(devices.filter((d) => d.kind === "audiooutput" && d.deviceId));
      })
      .catch(() => {});
  }, [canSelectSink, isActive]);

  useEffect(() => {
    if (callState === "ringing") {
      startOutgoingRingback();
      return () => {
        stopOutgoingRingback();
      };
    }
    stopOutgoingRingback();
  }, [callState]);

  const tryPlayRemoteMedia = () => {
    unlockCallSound();
    const el = callType === "video" ? remoteVideoRef.current : remoteAudioRef.current;
    if (!el || !remoteStream) return;
    el.muted = speakerMuted;
    el.volume = 1;
    el.play()
      .then(() => setAudioBlocked(false))
      .catch(() => {
        setAudioBlocked(true);
        // For video calls, start muted playback immediately if unmuted autoplay is blocked
        if (callType === "video" && remoteVideoRef.current) {
          remoteVideoRef.current.muted = true;
          remoteVideoRef.current.play().catch(() => {});
        }
      });
  };

  const toggleSpeaker = async () => {
    unlockCallSound();
    const nextMuted = !speakerMuted;
    setSpeakerMuted(nextMuted);

    const activeEl = callType === "video" ? remoteVideoRef.current : remoteAudioRef.current;
    if (activeEl) {
      activeEl.muted = nextMuted;
      activeEl.volume = nextMuted ? 0 : 1;
      if (!nextMuted) {
        activeEl.play().then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
      }
    }

    // If unmuting and browser supports audio output device routing (e.g. PC / Chrome), cycle speaker if multiple outputs exist
    if (!nextMuted && canSelectSink && audioOutputs.length > 1) {
      const nextIndex = (selectedSinkIndex + 1) % audioOutputs.length;
      const targetDevice = audioOutputs[nextIndex];
      try {
        const sinkTargets = [remoteAudioRef.current, remoteVideoRef.current].filter(Boolean) as Array<
          HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }
        >;
        for (const el of sinkTargets) {
          if (el.setSinkId) await el.setSinkId(targetDevice.deviceId);
        }
        setSelectedSinkIndex(nextIndex);
        toast({ title: `Speaker: ${targetDevice.label || "Output " + (nextIndex + 1)}` });
      } catch {
        // Ignore if browser blocks setSinkId
      }
    }
  };

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play().catch(() => {});
    }
  }, [callType, isActive, localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
    if (remoteStream && remoteStream.getTracks().length > 0) {
      tryPlayRemoteMedia();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callType, isActive, remoteStream]);

  if (callState === "idle") return null;

  const canPip = typeof document !== "undefined" && "pictureInPictureEnabled" in document && document.pictureInPictureEnabled;

  const handleFullscreen = () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      containerRef.current.requestFullscreen?.().catch(() => {});
    }
  };

  const handlePip = async () => {
    try {
      if (remoteVideoRef.current && document.pictureInPictureElement !== remoteVideoRef.current) {
        await remoteVideoRef.current.requestPictureInPicture();
      }
    } catch {
      // Unsupported or blocked
    }
  };

  const remoteAudioCount = remoteStream?.getAudioTracks().length ?? 0;
  const remoteVideoCount = remoteStream?.getVideoTracks().length ?? 0;
  const localAudioTrack = localStream?.getAudioTracks()[0];

  return (
    <div ref={containerRef} className="rounded-2xl border bg-slate-950 p-4 text-white shadow-xl">
      {/* Keep audio element mounted without display:none so mobile browsers allow playback */}
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        muted={callType === "video"}
        className="pointer-events-none h-0 w-0 opacity-0"
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={callState === "connected" ? "success" : callState === "failed" ? "destructive" : "secondary"}>
            {t(`call.${callState}`)}
          </Badge>
          {callState === "connected" && (
            <span className="font-mono text-xs text-slate-300">{formatDurationSeconds(elapsedSeconds)}</span>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-300">
          {callState === "connected" && (
            <span>
              {localAudioTrack && localAudioTrack.enabled ? "Mic On" : "Mic Muted"} •{" "}
              {remoteAudioCount > 0 ? "Audio Connected" : "Waiting for audio"}
              {callType === "video" ? (remoteVideoCount > 0 ? " • Video On" : " • Waiting for video") : ""}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Wifi className="h-3.5 w-3.5" />
            <span className="capitalize">{networkQuality}</span>
          </span>
        </div>
      </div>

      {audioBlocked && isActive && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-lg bg-amber-500/20 p-2.5 text-xs text-amber-200">
          <span>Your browser paused incoming audio. Tap to enable sound.</span>
          <Button size="sm" variant="secondary" onClick={tryPlayRemoteMedia}>
            <Volume2 className="h-4 w-4" /> Enable Sound
          </Button>
        </div>
      )}

      {callType === "video" && isActive && (
        <div className="relative mb-4 aspect-video w-full overflow-hidden rounded-xl bg-slate-900">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted={speakerMuted || audioBlocked}
            className="h-full w-full object-cover"
          />
          {remoteVideoCount === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
              {callState === "connected" ? "Remote camera is off or unavailable" : "Waiting for remote video..."}
            </div>
          )}
          {localStream && (
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-3 right-3 h-24 w-32 rounded-lg border border-white/30 bg-black object-cover shadow-lg"
            />
          )}
        </div>
      )}

      {errorMessage && (
        <div className="mb-3 rounded-lg bg-red-950/70 p-3 text-xs text-red-200">
          <p>{errorMessage}</p>
          {onFallbackToVoice && (
            <Button size="sm" variant="secondary" className="mt-2" onClick={onFallbackToVoice}>
              Record Voice Message Instead
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2">
        {isActive ? (
          <>
            <Button size="sm" variant={isMuted ? "destructive" : "secondary"} onClick={onToggleMute}>
              {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {isMuted ? "Unmute" : "Mute"}
            </Button>
            <Button
              size="sm"
              variant={speakerMuted ? "destructive" : "secondary"}
              onClick={toggleSpeaker}
              title={audioOutputs.length > 1 ? "Toggle Speaker / Switch Audio Output" : "Toggle Loud Speaker"}
            >
              {speakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {speakerMuted ? "Speaker Off" : "Speaker"}
            </Button>
            {callType === "video" && (
              <>
                <Button size="sm" variant={isCameraOff ? "destructive" : "secondary"} onClick={onToggleCamera}>
                  {isCameraOff ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                  {isCameraOff ? "Camera On" : "Camera Off"}
                </Button>
                <Button size="sm" variant="secondary" onClick={onSwitchCamera} title="Switch camera">
                  <RefreshCw className="h-4 w-4" />
                </Button>
                {canPip && (
                  <Button size="sm" variant="secondary" onClick={handlePip} title="Picture-in-Picture">
                    <PictureInPicture2 className="h-4 w-4" />
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={handleFullscreen} title="Fullscreen">
                  <Maximize2 className="h-4 w-4" />
                </Button>
              </>
            )}
            <Button size="sm" variant="destructive" onClick={onHangup}>
              <PhoneOff className="h-4 w-4" /> End Call
            </Button>
          </>
        ) : (
          <Button size="sm" variant="secondary" onClick={onDismiss}>
            Close Call View
          </Button>
        )}
      </div>
    </div>
  );
}
