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
    const nowIso = new Date().toISOString();
    const staleAuthCutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    let deletedFiles = 0;
    let markedRows = 0;

    // 1. Delete expired media (7 days old) and stale unfinalized uploads (>1h old) in batches
    for (let batch = 0; batch < 25; batch++) {
      const { data: expiredMedia, error: fetchErr } = await admin
        .from("media_attachments")
        .select("id, bucket_name, storage_path")
        .neq("upload_status", "deleted")
        .or(`expires_at.lte.${nowIso},upload_status.eq.expired,and(upload_status.eq.authorized,created_at.lte.${staleAuthCutoff})`)
        .limit(100);

      if (fetchErr) {
        return jsonResponse({ error: fetchErr.message }, 500, origin);
      }

      const rows = (expiredMedia ?? []) as Array<{ id: string; bucket_name: string; storage_path: string }>;
      if (rows.length === 0) break;

      const grouped = new Map<string, string[]>();
      for (const item of rows) {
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

      const ids = rows.map((m) => m.id);
      await admin.from("media_attachments").update({ upload_status: "deleted" }).in("id", ids);
      markedRows += ids.length;
    }

    // 2. Run database cleanup RPC (recalculates storage_usage so 100 MB quota frees up, keeps text/visitor logs 90d)
    const { data: dbSummary, error: dbErr } = await admin.rpc("cleanup_expired_data");
    if (dbErr) {
      return jsonResponse({ error: dbErr.message }, 500, origin);
    }

    await admin
      .from("retention_policies")
      .update({
        last_run_at: nowIso,
        last_deleted_count: markedRows,
      })
      .eq("policy_key", "visitor_media");

    return jsonResponse(
      { ok: true, deletedStorageFiles: deletedFiles, markedMediaRows: markedRows, dbSummary },
      200,
      origin,
    );
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Cleanup failed" }, 500, origin);
  }
});
