import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });
  try {
    const userClient = createUserClient(req.headers.get("authorization"));
    const { callId, reason } = await req.json();
    const { data, error } = await userClient.rpc("update_call_state", {
      p_call_id: callId,
      p_new_status: "rejected",
      p_reason: reason ?? "declined",
    });
    if (error) return jsonResponse({ error: error.message }, 400, origin);
    return jsonResponse(data, 200, origin);
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400, origin);
  }
});
