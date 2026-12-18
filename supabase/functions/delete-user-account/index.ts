import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });

  try {
    const userClient = createUserClient(req.headers.get("authorization"));
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return jsonResponse({ error: "Unauthorized" }, 401, origin);

    const uid = userData.user.id;
    const admin = createServiceClient();

    // Find owned properties and remove associated storage files
    const { data: ownedProps } = await admin.from("properties").select("id").eq("owner_id", uid);
    const propIds = ((ownedProps ?? []) as Array<{ id: string }>).map((p) => p.id);

    if (propIds.length > 0) {
      const { data: media } = await admin
        .from("media_attachments")
        .select("bucket_name, storage_path")
        .in("property_id", propIds);

      const byBucket = new Map<string, string[]>();
      for (const m of media ?? []) {
        const list = byBucket.get(m.bucket_name) ?? [];
        list.push(m.storage_path);
        byBucket.set(m.bucket_name, list);
      }
      for (const [bucket, paths] of byBucket.entries()) {
        if (paths.length > 0) {
          await admin.storage.from(bucket).remove(paths);
        }
      }
    }

    await admin.from("audit_logs").insert({
      actor_user_id: uid,
      actor_role: "owner",
      action: "account_deleted",
      metadata: { properties_removed: propIds.length },
    });

    const { error: delErr } = await admin.auth.admin.deleteUser(uid);
    if (delErr) return jsonResponse({ error: delErr.message }, 500, origin);

    return jsonResponse({ ok: true }, 200, origin);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Deletion failed" }, 500, origin);
  }
});
