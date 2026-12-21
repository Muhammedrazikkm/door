import { useEffect, useRef } from "react";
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
  Wifi,
} from "lucide-react";
import type { CallMachineState } from "@/types/app";
import type { CallType } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDurationSeconds } from "@/utils/format";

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

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play().catch(() => {});
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.play().catch(() => {});
    }
  }, [remoteStream]);

  if (callState === "idle") return null;

  const isActive = ["requesting", "ringing", "accepted", "connecting", "connected", "reconnecting"].includes(callState);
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

  return (
    <div ref={containerRef} className="rounded-2xl border bg-slate-950 p-4 text-white shadow-xl">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={callState === "connected" ? "success" : callState === "failed" ? "destructive" : "secondary"}>
            {t(`call.${callState}`)}
          </Badge>
          {callState === "connected" && (
            <span className="font-mono text-xs text-slate-300">{formatDurationSeconds(elapsedSeconds)}</span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Wifi className="h-3.5 w-3.5" />
          <span className="capitalize">{networkQuality}</span>
        </div>
      </div>

      {callType === "video" && isActive && (
        <div className="relative mb-4 aspect-video w-full overflow-hidden rounded-xl bg-slate-900">
          <video ref={remoteVideoRef} autoPlay playsInline className="h-full w-full object-cover" />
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
