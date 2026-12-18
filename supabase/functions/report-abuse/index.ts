import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });
  try {
    const userClient = createUserClient(req.headers.get("authorization"));
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return jsonResponse({ error: "Unauthorized" }, 401, origin);

    const body = await req.json();
    const { data, error } = await userClient
      .from("abuse_reports")
      .insert({
        reporter_user_id: userData.user.id,
        reporter_role: body.reporterRole ?? "visitor",
        property_id: body.propertyId ?? null,
        qr_code_id: body.qrCodeId ?? null,
        session_id: body.sessionId ?? null,
        message_id: body.messageId ?? null,
        category: body.category ?? "other",
        description: body.description,
      })
      .select()
      .single();

    if (error) return jsonResponse({ error: error.message }, 400, origin);
    return jsonResponse(data, 200, origin);
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400, origin);
  }
});
