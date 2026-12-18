import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });
  try {
    const userClient = createUserClient(req.headers.get("authorization"));
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return jsonResponse({ error: "Unauthorized" }, 401, origin);

    const { endpoint, keys, deviceLabel, platform } = await req.json();
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return jsonResponse({ error: "Invalid push subscription payload" }, 400, origin);
    }

    const { data, error } = await userClient
      .from("push_subscriptions")
      .upsert(
        {
          user_id: userData.user.id,
          endpoint,
          p256dh: keys.p256dh,
          auth_key: keys.auth,
          device_label: deviceLabel ?? "Web Browser",
          platform: platform ?? "web",
          is_active: true,
          failure_count: 0,
        },
        { onConflict: "endpoint" }
      )
      .select()
      .single();

    if (error) return jsonResponse({ error: error.message }, 400, origin);
    return jsonResponse(data, 200, origin);
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400, origin);
  }
});
