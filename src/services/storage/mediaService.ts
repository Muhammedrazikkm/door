import imageCompression from "browser-image-compression";
import { APP_LIMITS } from "@/constants/limits";
import { getSupabaseClient } from "@/services/supabase/client";

export function detectSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined") return "audio/webm";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime.split(";")[0];
  }
  return "audio/webm";
}

export function detectSupportedVideoMime(): string {
  if (typeof MediaRecorder === "undefined") return "video/webm";
  const candidates = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime.split(";")[0];
  }
  return "video/webm";
}

export function validateMediaFile(
  mediaKind: "voice" | "video" | "photo",
  sizeBytes: number,
  mimeType: string
): { valid: boolean; error?: string } {
  if (sizeBytes <= 0) return { valid: false, error: "File is empty" };
  if (mediaKind === "voice") {
    if (sizeBytes > APP_LIMITS.MAX_VOICE_BYTES) {
      return { valid: false, error: "Voice message exceeds 1 MB limit" };
    }
    if (!mimeType.startsWith("audio/")) {
      return { valid: false, error: "Unsupported audio file format" };
    }
  } else if (mediaKind === "video") {
    if (sizeBytes > APP_LIMITS.MAX_VIDEO_BYTES) {
      return { valid: false, error: "Video message exceeds 5 MB limit" };
    }
    if (!mimeType.startsWith("video/")) {
      return { valid: false, error: "Unsupported video file format" };
    }
  } else if (mediaKind === "photo") {
    if (sizeBytes > APP_LIMITS.MAX_PHOTO_BYTES) {
      return { valid: false, error: "Photo exceeds 1 MB upload limit" };
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      return { valid: false, error: "Only JPEG, PNG, and WebP images are allowed" };
    }
  }
  return { valid: true };
}

/**
 * Rotates (if requested), redraws onto Canvas to strip EXIF metadata (including GPS),
 * and compresses to <= 500 KB target.
 */
export async function processVisitorPhoto(file: File, rotationDeg = 0): Promise<File> {
  const compressed = await imageCompression(file, {
    maxSizeMB: 0.48,
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: "image/jpeg",
  });

  const bitmap = await createImageBitmap(compressed);
  const canvas = document.createElement("canvas");
  const normalizedRot = ((rotationDeg % 360) + 360) % 360;
  const swap = normalizedRot === 90 || normalizedRot === 270;
  canvas.width = swap ? bitmap.height : bitmap.width;
  canvas.height = swap ? bitmap.width : bitmap.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return compressed;

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normalizedRot * Math.PI) / 180);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))),
      "image/jpeg",
      0.82
    );
  });

  return new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" });
}

export async function uploadVisitorMedia(params: {
  sessionId: string;
  mediaKind: "voice" | "video" | "photo";
  blob: Blob;
  durationSeconds?: number;
  caption?: string;
  onProgress?: (pct: number) => void;
}): Promise<{ messageId: string; attachmentId: string }> {
  const mimeType = (params.blob.type || (params.mediaKind === "photo" ? "image/jpeg" : params.mediaKind === "voice" ? "audio/webm" : "video/webm")).split(";")[0];
  const check = validateMediaFile(params.mediaKind, params.blob.size, mimeType);
  if (!check.valid) throw new Error(check.error);

  const supabase = getSupabaseClient();
  params.onProgress?.(15);

  const { data: authData, error: authErr } = await supabase.rpc("authorize_media_upload", {
    p_session_id: params.sessionId,
    p_media_kind: params.mediaKind,
    p_mime_type: mimeType,
    p_size_bytes: params.blob.size,
    p_duration_seconds: params.durationSeconds ?? null,
  });
  if (authErr) throw new Error(authErr.message);

  const { attachment_id, bucket, storage_path } = authData as {
    attachment_id: string;
    bucket: string;
    storage_path: string;
  };
  params.onProgress?.(45);

  const { error: uploadErr } = await supabase.storage
    .from(bucket)
    .upload(storage_path, params.blob, { contentType: mimeType, upsert: false });
  if (uploadErr) {
    throw new Error(uploadErr.message);
  }
  params.onProgress?.(85);

  const { data: finData, error: finErr } = await supabase.rpc("finalize_media_attachment", {
    p_attachment_id: attachment_id,
    p_caption: params.caption ?? null,
  });
  if (finErr) throw new Error(finErr.message);

  params.onProgress?.(100);
  const res = finData as { message_id: string; attachment_id: string };
  return { messageId: res.message_id, attachmentId: res.attachment_id };
}

export async function getSignedMediaUrl(bucket: string, storagePath: string, expiresInSeconds = 300): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "Could not generate authorized media URL");
  }
  return data.signedUrl;
}
