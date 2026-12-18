import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(origin) });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, origin);
  }

  try {
    const { token } = await req.json();
    const remoteIp = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? undefined;
    const result = await verifyTurnstileToken(token, remoteIp);
    return jsonResponse(result, result.ok ? 200 : 400, origin);
  } catch {
    return jsonResponse({ ok: false, error: "Invalid request payload" }, 400, origin);
  }
});
