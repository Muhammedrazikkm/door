import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });
  try {
    const userClient = createUserClient(req.headers.get("authorization"));
    const { sessionId, mediaKind, mimeType, sizeBytes, durationSeconds } = await req.json();
    const { data, error } = await userClient.rpc("authorize_media_upload", {
      p_session_id: sessionId,
      p_media_kind: mediaKind,
      p_mime_type: mimeType,
      p_size_bytes: sizeBytes,
      p_duration_seconds: durationSeconds ?? null,
    });
    if (error) return jsonResponse({ error: error.message }, 400, origin);
    return jsonResponse(data, 200, origin);
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400, origin);
  }
});
