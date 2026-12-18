import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createUserClient } from "../_shared/supabase.ts";
import { isSmtpConfigured, sendEmail } from "../_shared/mailer.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });
  try {
    const userClient = createUserClient(req.headers.get("authorization"));
    const body = await req.json();
    const { data, error } = await userClient.rpc("create_member_invitation", {
      p_property_id: body.propertyId,
      p_invitee_name: body.inviteeName,
      p_invitee_email: body.inviteeEmail ?? null,
      p_relationship: body.relationship ?? "relative",
      p_custom_relationship: body.customRelationship ?? null,
      p_permissions: body.permissions ?? {},
    });
    if (error) return jsonResponse({ error: error.message }, 400, origin);

    let emailSent = false;
    const token = (data as { token?: string })?.token;
    const inviteeEmail = typeof body.inviteeEmail === "string" ? body.inviteeEmail.trim() : "";

    if (inviteeEmail && token && isSmtpConfigured()) {
      const appOrigin = body.appOrigin || "https://door.nestmategroup.online";
      const inviteUrl = `${String(appOrigin).replace(/\/$/, "")}/invite/${token}`;
      const mailRes = await sendEmail({
        to: inviteeEmail,
        subject: "You are invited to join a property on NestDoor",
        text: `Hi ${body.inviteeName || "there"},\n\nYou have been invited to join a property on NestDoor (${body.relationship || "member"}).\n\nOpen this invitation link to accept:\n${inviteUrl}\n\nThis link expires in 7 days.`,
      });
      emailSent = mailRes.ok;
    }

    return jsonResponse({ ...(data as Record<string, unknown>), emailSent }, 200, origin);
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400, origin);
  }
});
