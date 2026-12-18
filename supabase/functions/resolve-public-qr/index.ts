import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabase.ts";
import { checkRateLimit } from "../_shared/rateLimit.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(origin) });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, origin);
  }

  try {
    const { publicId } = await req.json();
    if (typeof publicId !== "string" || !/^[A-Za-z0-9_-]{12,32}$/.test(publicId)) {
      return jsonResponse({ valid: false, reason: "invalid_format" }, 400, origin);
    }

    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "unknown";
    const admin = createServiceClient();
    const rl = await checkRateLimit(admin, `qr_resolve:${ip}:${publicId}`, "resolve_qr", 60, 10);
    if (!rl.allowed) {
      return jsonResponse({ valid: false, reason: "rate_limited" }, 429, origin);
    }

    const { data, error } = await admin.rpc("resolve_public_qr", { p_public_id: publicId });
    if (error) {
      return jsonResponse({ valid: false, reason: "server_error" }, 500, origin);
    }

    return jsonResponse(data, 200, origin);
  } catch {
    return jsonResponse({ valid: false, reason: "bad_request" }, 400, origin);
  }
});
