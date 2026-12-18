import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });
  try {
    const userClient = createUserClient(req.headers.get("authorization"));
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return jsonResponse({ error: "Unauthorized" }, 401, origin);

    const { endpoint, subscriptionId } = await req.json();
    let query = userClient.from("push_subscriptions").delete().eq("user_id", userData.user.id);
    if (subscriptionId) query = query.eq("id", subscriptionId);
    else if (endpoint) query = query.eq("endpoint", endpoint);
    else return jsonResponse({ error: "Missing endpoint or subscriptionId" }, 400, origin);

    const { error } = await query;
    if (error) return jsonResponse({ error: error.message }, 400, origin);
    return jsonResponse({ ok: true }, 200, origin);
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400, origin);
  }
});
