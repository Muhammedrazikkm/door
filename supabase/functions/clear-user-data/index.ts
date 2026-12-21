import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase.ts";

type ClearScope = "media_only" | "all_visitor_data";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });

  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader) return jsonResponse({ error: "Missing authorization header" }, 401, origin);

    const userClient = createUserClient(authHeader);
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return jsonResponse({ error: "Unauthorized" }, 401, origin);

    const body = await req.json().catch(() => ({})) as { scope?: string; propertyId?: string };
    const scope: ClearScope = body.scope === "all_visitor_data" ? "all_visitor_data" : "media_only";
    const propertyId = typeof body.propertyId === "string" && body.propertyId.trim() ? body.propertyId.trim() : null;

    const uid = userData.user.id;
    const admin = createServiceClient();

    let propsQuery = admin.from("properties").select("id").eq("owner_id", uid);
    if (propertyId) {
      propsQuery = propsQuery.eq("id", propertyId);
    }

    const { data: ownedProps, error: propsErr } = await propsQuery;
    if (propsErr) return jsonResponse({ error: propsErr.message }, 500, origin);

    const propIds = ((ownedProps ?? []) as Array<{ id: string }>).map((p) => p.id);
    if (propIds.length === 0) {
      return jsonResponse({ error: "No matching owned properties found" }, 404, origin);
    }

    let deletedStorageFiles = 0;

    // Delete all stored visitor media files in batches for the selected properties
    while (true) {
      const { data: mediaBatch, error: mediaErr } = await admin
        .from("media_attachments")
        .select("id, bucket_name, storage_path")
        .in("property_id", propIds)
        .neq("upload_status", "deleted")
        .limit(100);

      if (mediaErr) return jsonResponse({ error: mediaErr.message }, 500, origin);
      const rows = (mediaBatch ?? []) as Array<{ id: string; bucket_name: string; storage_path: string }>;
      if (rows.length === 0) break;

      const byBucket = new Map<string, string[]>();
      for (const row of rows) {
        const list = byBucket.get(row.bucket_name) ?? [];
        list.push(row.storage_path);
        byBucket.set(row.bucket_name, list);
      }

      for (const [bucket, paths] of byBucket.entries()) {
        if (paths.length > 0) {
          const { error: rmErr } = await admin.storage.from(bucket).remove(paths);
          if (!rmErr) {
            deletedStorageFiles += paths.length;
          }
        }
      }

      const ids = rows.map((r) => r.id);
      if (scope === "all_visitor_data") {
        await admin.from("media_attachments").delete().in("id", ids);
      } else {
        await admin.from("media_attachments").update({ upload_status: "deleted" }).in("id", ids);
      }
    }

    if (scope === "all_visitor_data") {
      // Remove any already-expired media rows and clear all visitor sessions (cascades to details, chats, calls, doorbells, deliveries)
      await admin.from("media_attachments").delete().in("property_id", propIds);
      await admin.from("visitor_sessions").delete().in("property_id", propIds);
      await admin.from("qr_scan_events").delete().in("property_id", propIds);
      await admin.from("blocked_visitors").delete().in("property_id", propIds);
      await admin.from("notifications").delete().in("property_id", propIds);
    }

    for (const pid of propIds) {
      await admin.rpc("recalculate_property_storage_usage", { p_property_id: pid });
    }

    await admin.from("audit_logs").insert({
      actor_user_id: uid,
      actor_role: "owner",
      action: scope === "all_visitor_data" ? "owner_cleared_visitor_data" : "owner_cleared_media",
      metadata: {
        scope,
        property_ids: propIds,
        deleted_storage_files: deletedStorageFiles,
      },
    });

    return jsonResponse(
      {
        ok: true,
        scope,
        deletedStorageFiles,
        clearedProperties: propIds.length,
      },
      200,
      origin,
    );
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Failed to clear data" }, 500, origin);
  }
});
