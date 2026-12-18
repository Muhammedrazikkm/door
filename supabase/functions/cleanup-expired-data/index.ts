import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });

  try {
    const cleanupSecret = Deno.env.get("CLEANUP_CRON_SECRET");
    const authHeader = req.headers.get("authorization");
    const cronHeader = req.headers.get("x-cleanup-secret");

    let authorized = false;
    if (cleanupSecret && cronHeader === cleanupSecret) {
      authorized = true;
    } else if (authHeader) {
      const userClient = createUserClient(authHeader);
      const { data: userData } = await userClient.auth.getUser();
      if (userData.user) {
        const admin = createServiceClient();
        const { data: isAdmin } = await admin.rpc("is_platform_admin", { p_uid: userData.user.id });
        authorized = Boolean(isAdmin);
      }
    }

    if (!authorized) {
      return jsonResponse({ error: "Unauthorized cleanup trigger" }, 401, origin);
    }

    const admin = createServiceClient();

    // 1. Fetch batch of expired media attachments (do not touch 'authorized' uploads < 1 hour old)
    const nowIso = new Date().toISOString();
    const { data: expiredMedia } = await admin
      .from("media_attachments")
      .select("id, bucket_name, storage_path, property_id, media_kind, size_bytes")
      .or(`expires_at.lte.${nowIso},upload_status.eq.expired`)
      .neq("upload_status", "deleted")
      .limit(100);

    let deletedFiles = 0;
    const grouped = new Map<string, string[]>();
    for (const item of expiredMedia ?? []) {
      const arr = grouped.get(item.bucket_name) ?? [];
      arr.push(item.storage_path);
      grouped.set(item.bucket_name, arr);
    }

    for (const [bucket, paths] of grouped.entries()) {
      const { error: storageErr } = await admin.storage.from(bucket).remove(paths);
      if (!storageErr) {
        deletedFiles += paths.length;
      }
    }

    if ((expiredMedia ?? []).length > 0) {
      const ids = (expiredMedia as Array<{ id: string }>).map((m) => m.id);
      await admin.from("media_attachments").update({ upload_status: "deleted" }).in("id", ids);
    }

    // 2. Run database cleanup RPC
    const { data: dbSummary, error: dbErr } = await admin.rpc("cleanup_expired_data");
    if (dbErr) {
      return jsonResponse({ error: dbErr.message }, 500, origin);
    }

    return jsonResponse({ ok: true, deletedStorageFiles: deletedFiles, dbSummary }, 200, origin);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Cleanup failed" }, 500, origin);
  }
});
