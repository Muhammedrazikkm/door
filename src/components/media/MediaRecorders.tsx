import { useEffect, useRef, useState } from "react";
import { Camera, Download, Mic, Pause, Play, RotateCw, Square, Upload, Video, X } from "lucide-react";
import { APP_LIMITS } from "@/constants/limits";
import type { MediaAttachment } from "@/types/database";
import {
  detectSupportedAudioMime,
  detectSupportedVideoMime,
  getSignedMediaUrl,
  processVisitorPhoto,
  uploadVisitorMedia,
} from "@/services/storage/mediaService";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Progress } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/stores/toastStore";
import { formatBytes, formatDurationSeconds } from "@/utils/format";

export function VoiceRecorderDialog({
  open,
  onOpenChange,
  sessionId,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sessionId: string;
  onUploaded: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopResources = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
    setPaused(false);
    setLevel(0);
  };

  useEffect(() => {
    if (!open) {
      stopResources();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setBlob(null);
      setPreviewUrl(null);
      setSeconds(0);
      setProgress(0);
      setError(null);
    }
  }, [open, previewUrl]);

  const startRecording = async () => {
    setError(null);
    setBlob(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSeconds(0);

    try {
      if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("Voice recording is unsupported in this browser. Use the audio file upload below.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Audio level visualizer
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tickLevel = () => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setLevel(Math.min(100, Math.round((avg / 128) * 100)));
          rafRef.current = requestAnimationFrame(tickLevel);
        };
        tickLevel();
      }

      const mime = detectSupportedAudioMime();
      const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000 });
      recorderRef.current = rec;
      chunksRef.current = [];

      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const recorded = new Blob(chunksRef.current, { type: mime });
        setBlob(recorded);
        setPreviewUrl(URL.createObjectURL(recorded));
        stopResources();
      };

      rec.start(250);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= APP_LIMITS.MAX_VOICE_SECONDS) {
            rec.stop();
            return APP_LIMITS.MAX_VOICE_SECONDS;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      stopResources();
      setError(err instanceof Error ? err.message : "Microphone access denied");
    }
  };

  const handleUpload = async () => {
    if (!blob) return;
    setUploading(true);
    setError(null);
    try {
      await uploadVisitorMedia({
        sessionId,
        mediaKind: "voice",
        blob,
        durationSeconds: seconds || 1,
        onProgress: setProgress,
      });
      toast({ title: "Voice message sent", variant: "success" });
      onUploaded();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Mic className="h-5 w-5 text-primary" /> Record Voice Message</DialogTitle>
          <DialogDescription>Maximum {APP_LIMITS.MAX_VOICE_SECONDS}s • {formatBytes(APP_LIMITS.MAX_VOICE_BYTES)} limit</DialogDescription>
        </DialogHeader>

        {error && <p className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}

        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border bg-muted/30 p-4">
            <span className="font-mono text-xl font-bold">{formatDurationSeconds(seconds)}</span>
            <div className="h-3 w-40 overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-primary transition-all" style={{ width: `${level}%` }} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {!recording ? (
              <Button onClick={startRecording} className="flex-1">
                <Mic className="h-4 w-4" /> {blob ? "Record Again" : "Start Recording"}
              </Button>
            ) : (
              <>
                {recorderRef.current?.state !== "inactive" && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (!recorderRef.current) return;
                      if (paused) {
                        recorderRef.current.resume();
                        setPaused(false);
                      } else {
                        recorderRef.current.pause();
                        setPaused(true);
                      }
                    }}
                  >
                    {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {paused ? "Resume" : "Pause"}
                  </Button>
                )}
                <Button variant="destructive" onClick={() => recorderRef.current?.stop()}>
                  <Square className="h-4 w-4" /> Stop
                </Button>
              </>
            )}
          </div>

          {previewUrl && (
            <div className="space-y-2 rounded-lg border p-3">
              <audio controls src={previewUrl} className="w-full" />
              <p className="text-xs text-muted-foreground">Size: {blob ? formatBytes(blob.size) : "—"}</p>
            </div>
          )}

          <div>
            <Label className="text-xs">Or upload an audio file (fallback, max 1 MB)</Label>
            <Input
              type="file"
              accept="audio/*"
              className="mt-1"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setBlob(f);
                  setPreviewUrl(URL.createObjectURL(f));
                }
              }}
            />
          </div>

          {uploading && <Progress value={progress} />}

          {blob && (
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setBlob(null); setPreviewUrl(null); }}>Delete</Button>
              <Button onClick={handleUpload} disabled={uploading}>
                <Upload className="h-4 w-4" /> {uploading ? "Uploading..." : "Send Voice Message"}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function VideoRecorderDialog({
  open,
  onOpenChange,
  sessionId,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sessionId: string;
  onUploaded: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const stopResources = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
  };

  useEffect(() => {
    if (!open) {
      stopResources();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setBlob(null);
      setPreviewUrl(null);
      setSeconds(0);
      setError(null);
    }
  }, [open, previewUrl]);

  const startRecording = async () => {
    setError(null);
    setBlob(null);
    setPreviewUrl(null);
    setSeconds(0);

    try {
      if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("Video recording unavailable in this browser. Select a video file below.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: facing },
      });
      streamRef.current = stream;
      if (liveVideoRef.current) liveVideoRef.current.srcObject = stream;

      const mime = detectSupportedVideoMime();
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 450_000 });
      recorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const recorded = new Blob(chunksRef.current, { type: mime });
        setBlob(recorded);
        setPreviewUrl(URL.createObjectURL(recorded));
        stopResources();
      };

      rec.start(500);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= APP_LIMITS.MAX_VIDEO_SECONDS) {
            rec.stop();
            return APP_LIMITS.MAX_VIDEO_SECONDS;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      stopResources();
      setError(err instanceof Error ? err.message : "Camera or microphone permission denied");
    }
  };

  const handleUpload = async () => {
    if (!blob) return;
    setUploading(true);
    setError(null);
    try {
      await uploadVisitorMedia({
        sessionId,
        mediaKind: "video",
        blob,
        durationSeconds: seconds || 1,
        onProgress: setProgress,
      });
      toast({ title: "Video message sent", variant: "success" });
      onUploaded();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Video className="h-5 w-5 text-primary" /> Record Video Message</DialogTitle>
          <DialogDescription>Max {APP_LIMITS.MAX_VIDEO_SECONDS}s • 480p preferred • {formatBytes(APP_LIMITS.MAX_VIDEO_BYTES)} limit</DialogDescription>
        </DialogHeader>
        {error && <p className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
        <div className="space-y-3">
          {!previewUrl ? (
            <video ref={liveVideoRef} autoPlay muted playsInline className="aspect-video w-full rounded-xl bg-black object-cover" />
          ) : (
            <video controls src={previewUrl} className="aspect-video w-full rounded-xl bg-black" />
          )}

          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-bold">{formatDurationSeconds(seconds)} / 00:30</span>
            <Button
              size="sm"
              variant="outline"
              disabled={recording}
              onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
            >
              Camera: {facing === "user" ? "Front" : "Rear"}
            </Button>
          </div>

          <div className="flex gap-2">
            {!recording ? (
              <Button onClick={startRecording} className="flex-1"><Video className="h-4 w-4" /> {blob ? "Record Again" : "Start Recording"}</Button>
            ) : (
              <Button variant="destructive" className="flex-1" onClick={() => recorderRef.current?.stop()}><Square className="h-4 w-4" /> Stop</Button>
            )}
          </div>

          <div>
            <Label className="text-xs">Or upload video clip (max 5 MB)</Label>
            <Input
              type="file"
              accept="video/*"
              className="mt-1"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setBlob(f);
                  setPreviewUrl(URL.createObjectURL(f));
                }
              }}
            />
          </div>

          {uploading && <Progress value={progress} />}
          {blob && (
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setBlob(null); setPreviewUrl(null); }}>Discard</Button>
              <Button onClick={handleUpload} disabled={uploading}><Upload className="h-4 w-4" /> Send Video</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PhotoCaptureDialog({
  open,
  onOpenChange,
  sessionId,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sessionId: string;
  onUploaded: () => void;
}) {
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [processedFile, setProcessedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);

  const handleSelectFile = async (file: File, rot = 0) => {
    setRawFile(file);
    try {
      const processed = await processVisitorPhoto(file, rot);
      setProcessedFile(processed);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(processed));
    } catch (err) {
      toast({ title: "Image processing failed", description: err instanceof Error ? err.message : "Invalid image", variant: "destructive" });
    }
  };

  const handleRotate = async () => {
    if (!rawFile) return;
    const next = (rotation + 90) % 360;
    setRotation(next);
    await handleSelectFile(rawFile, next);
  };

  const handleUpload = async () => {
    if (!processedFile) return;
    setUploading(true);
    try {
      await uploadVisitorMedia({
        sessionId,
        mediaKind: "photo",
        blob: processedFile,
        caption: caption.trim() || undefined,
        onProgress: setProgress,
      });
      toast({ title: "Photo sent", variant: "success" });
      setRawFile(null);
      setProcessedFile(null);
      setPreviewUrl(null);
      setCaption("");
      onUploaded();
      onOpenChange(false);
    } catch (err) {
      toast({ title: "Upload failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Camera className="h-5 w-5 text-primary" /> Send Photo</DialogTitle>
          <DialogDescription>Automatically compressed (~500 KB) with EXIF location metadata stripped.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border p-3 text-xs font-medium hover:bg-muted">
              <Camera className="h-4 w-4 text-primary" /> Take Photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleSelectFile(e.target.files[0], 0)}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border p-3 text-xs font-medium hover:bg-muted">
              <Upload className="h-4 w-4 text-primary" /> From Gallery
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleSelectFile(e.target.files[0], 0)}
              />
            </label>
          </div>

          {previewUrl && (
            <div className="space-y-2">
              <img src={previewUrl} alt="Selected preview" className="max-h-64 w-full rounded-lg border object-contain bg-black/5" />
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Compressed: {processedFile ? formatBytes(processedFile.size) : "—"}</span>
                <Button size="sm" variant="outline" onClick={handleRotate}><RotateCw className="h-3.5 w-3.5" /> Rotate</Button>
              </div>
              <Input placeholder="Optional caption (e.g. Left parcel at door)" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} />
            </div>
          )}

          {uploading && <Progress value={progress} />}

          {processedFile && (
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setProcessedFile(null); setPreviewUrl(null); }}>Remove</Button>
              <Button onClick={handleUpload} disabled={uploading}>{uploading ? "Uploading..." : "Send Photo"}</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function MediaAttachmentPlayer({ attachment }: { attachment: MediaAttachment }) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const loadSigned = async () => {
    if (signedUrl) return;
    setLoading(true);
    try {
      const url = await getSignedMediaUrl(attachment.bucket_name, attachment.storage_path, 300);
      setSignedUrl(url);
    } catch (err) {
      toast({ title: "Cannot load media", description: err instanceof Error ? err.message : "Unauthorized or expired", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (attachment.upload_status === "deleted") {
    return <span className="text-xs italic opacity-75">[Media expired/deleted]</span>;
  }

  return (
    <div className="mt-1.5 max-w-full space-y-2 overflow-hidden rounded-lg border bg-background/70 p-2 text-foreground">
      {!signedUrl ? (
        <Button size="sm" variant="outline" className="h-auto max-w-full whitespace-normal py-1.5 text-left" onClick={loadSigned} disabled={loading}>
          {loading ? "Authorizing..." : `Load ${attachment.media_kind} (${formatBytes(attachment.size_bytes)})`}
        </Button>
      ) : attachment.media_kind === "voice" ? (
        <div className="space-y-1.5">
          <audio
            ref={audioRef}
            controls
            src={signedUrl}
            className="h-9 w-full max-w-full sm:max-w-xs"
            onPlay={() => {
              if (audioRef.current) audioRef.current.playbackRate = speed;
            }}
          />
          <div className="flex items-center justify-between text-[11px]">
            <div className="flex gap-1">
              {[1, 1.25, 1.5, 2].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setSpeed(r);
                    if (audioRef.current) audioRef.current.playbackRate = r;
                  }}
                  className={`rounded px-1.5 py-0.5 ${speed === r ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                >
                  {r}x
                </button>
              ))}
            </div>
            <a href={signedUrl} download className="flex items-center gap-1 text-primary underline">
              <Download className="h-3 w-3" /> Save
            </a>
          </div>
        </div>
      ) : attachment.media_kind === "video" ? (
        <div className="space-y-1">
          <video controls src={signedUrl} className="max-h-56 w-full rounded bg-black" />
          <a href={signedUrl} download className="inline-flex items-center gap-1 text-[11px] text-primary underline">
            <Download className="h-3 w-3" /> Download clip
          </a>
        </div>
      ) : (
        <div className="space-y-1">
          <img
            src={signedUrl}
            alt={attachment.caption || "Visitor photo"}
            onClick={() => setLightboxOpen(true)}
            className="max-h-48 cursor-pointer rounded object-cover"
          />
          <a href={signedUrl} download className="inline-flex items-center gap-1 text-[11px] text-primary underline">
            <Download className="h-3 w-3" /> Download photo
          </a>
          {lightboxOpen && (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4" onClick={() => setLightboxOpen(false)}>
              <button type="button" className="absolute right-4 top-4 text-white" aria-label="Close lightbox"><X className="h-6 w-6" /></button>
              <img src={signedUrl} alt="Full size" className="max-h-[90vh] max-w-full rounded" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
