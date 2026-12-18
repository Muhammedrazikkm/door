import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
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
    const authHeader = req.headers.get("authorization");
    const userClient = createUserClient(authHeader);
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ error: "Unauthorized" }, 401, origin);
    }

    const body = await req.json();
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "unknown";

    const captcha = await verifyTurnstileToken(body.turnstileToken, ip);
    if (!captcha.ok) {
      return jsonResponse({ error: captcha.error ?? "CAPTCHA verification failed" }, 400, origin);
    }

    const admin = createServiceClient();
    const rl = await checkRateLimit(admin, `visitor_session:${ip}:${body.publicId}`, "create_session", 15, 10);
    if (!rl.allowed) {
      return jsonResponse({ error: "Too many visitor attempts. Please try again later." }, 429, origin);
    }

    const { data, error } = await userClient.rpc("create_visitor_session", {
      p_public_id: body.publicId,
      p_full_name: body.fullName,
      p_purpose: body.purpose,
      p_country_code: body.countryCode ?? null,
      p_mobile_number: body.mobileNumber ?? null,
      p_email: body.email ?? null,
      p_purpose_description: body.purposeDescription ?? null,
      p_language: body.language ?? "en",
      p_turnstile_verified: true,
      p_client_fingerprint_hash: body.clientHash ?? null,
    });

    if (error) {
      return jsonResponse({ error: error.message }, 400, origin);
    }

    return jsonResponse(data, 200, origin);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Bad request" }, 400, origin);
  }
});
