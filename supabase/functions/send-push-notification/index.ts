import webpush from "npm:web-push@3.6.7";
import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });

  try {
    const userClient = createUserClient(req.headers.get("authorization"));
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return jsonResponse({ error: "Unauthorized" }, 401, origin);

    const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
    const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
    const vapidSubject = Deno.env.get("VAPID_SUBJECT") ?? "mailto:support@nestmategroup.online";

    if (!vapidPublic || !vapidPrivate) {
      return jsonResponse({ skipped: true, reason: "VAPID keys not configured on server" }, 200, origin);
    }

    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

    const { propertyId, title, body, url, tag, userIds } = await req.json();
    const admin = createServiceClient();

    // Verify caller is either a property member or active visitor session owner for that property
    const { data: isMember } = await admin.rpc("is_property_member", { p_property_id: propertyId, p_uid: userData.user.id });
    let isAuthorized = Boolean(isMember);
    if (!isAuthorized) {
      const { data: sessionRow } = await admin
        .from("visitor_sessions")
        .select("id")
        .eq("property_id", propertyId)
        .eq("visitor_auth_uid", userData.user.id)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();
      isAuthorized = Boolean(sessionRow);
    }
    if (!isAuthorized) return jsonResponse({ error: "Forbidden" }, 403, origin);

    // Fetch eligible member subscriptions
    let targetUserIds: string[] = Array.isArray(userIds) ? userIds : [];
    if (targetUserIds.length === 0) {
      const { data: members } = await admin
        .from("property_members")
        .select("user_id, member_permissions!inner(receive_notifications)")
        .eq("property_id", propertyId)
        .eq("is_suspended", false)
        .eq("member_permissions.receive_notifications", true);
      targetUserIds = ((members ?? []) as Array<{ user_id: string }>).map((m) => m.user_id);
    }

    if (targetUserIds.length === 0) {
      return jsonResponse({ sent: 0 }, 200, origin);
    }

    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("*")
      .in("user_id", targetUserIds)
      .eq("is_active", true);

    const { data: prefs } = await admin
      .from("notification_preferences")
      .select("user_id, show_lockscreen_preview, enable_web_push")
      .in("user_id", targetUserIds);

    type PrefRow = { user_id: string; show_lockscreen_preview: boolean; enable_web_push: boolean };
    const prefMap = new Map<string, PrefRow>(((prefs ?? []) as PrefRow[]).map((p) => [p.user_id, p]));
    let sent = 0;
    const staleIds: string[] = [];

    for (const sub of subs ?? []) {
      const pref = prefMap.get(sub.user_id);
      if (pref && pref.enable_web_push === false) continue;

      const safeBody = pref?.show_lockscreen_preview ? body : "New visitor activity on NestDoor";
      const payload = JSON.stringify({
        title: title ?? "NestDoor Alert",
        body: safeBody,
        url: url ?? "/dashboard/notifications",
        tag: tag ?? "nestdoor-alert",
      });

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth_key },
          },
          payload,
          { TTL: 60 }
        );
        sent++;
        await admin
          .from("push_subscriptions")
          .update({ last_used_at: new Date().toISOString(), failure_count: 0 })
          .eq("id", sub.id);
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
        } else {
          await admin
            .from("push_subscriptions")
            .update({ failure_count: (sub.failure_count ?? 0) + 1 })
            .eq("id", sub.id);
        }
      }
    }

    if (staleIds.length > 0) {
      await admin.from("push_subscriptions").delete().in("id", staleIds);
    }

    return jsonResponse({ sent, cleanedStale: staleIds.length }, 200, origin);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Push failed" }, 400, origin);
  }
});
