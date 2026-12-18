import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabase.ts";
import { checkRateLimit } from "../_shared/rateLimit.ts";
import { isSmtpConfigured, sendEmail } from "../_shared/mailer.ts";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405, origin);

  try {
    if (!isSmtpConfigured()) {
      return jsonResponse(
        { error: "SMTP_USER and SMTP_PASS secrets must be configured to send authentication emails via Nodemailer." },
        503,
        origin
      );
    }

    const body = await req.json();
    const action = body.action as "signup" | "recovery";
    const email = String(body.email ?? "").trim().toLowerCase();
    const redirectTo = String(body.redirectTo ?? "https://door.nestmategroup.online");

    if (!email || !email.includes("@")) {
      return jsonResponse({ error: "Valid email address is required" }, 400, origin);
    }

    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "unknown";
    const admin = createServiceClient();
    const rl = await checkRateLimit(admin, `auth_email:${ip}:${action}`, "auth_email", 10, 15);
    if (!rl.allowed) {
      return jsonResponse({ error: "Too many email requests. Please try again later." }, 429, origin);
    }

    if (action === "signup") {
      const password = String(body.password ?? "");
      if (password.length < 8) {
        return jsonResponse({ error: "Password must be at least 8 characters" }, 400, origin);
      }

      const fullName = String(body.fullName ?? "").trim() || "Homeowner";
      const countryCode = String(body.countryCode ?? "+91");
      const mobileNumber = String(body.mobileNumber ?? "").trim();
      const preferredLanguage = String(body.preferredLanguage ?? "en");

      const { data, error } = await admin.auth.admin.generateLink({
        type: "signup",
        email,
        password,
        options: {
          redirectTo,
          data: {
            full_name: fullName,
            country_code: countryCode,
            mobile_number: mobileNumber,
            preferred_language: preferredLanguage,
          },
        },
      });

      if (error || !data?.properties?.action_link) {
        return jsonResponse({ error: error?.message ?? "Could not create account" }, 400, origin);
      }

      const actionLink = data.properties.action_link;
      const mailRes = await sendEmail({
        to: email,
        subject: "Verify your NestDoor email address",
        text: `Hi ${fullName},\n\nWelcome to NestDoor! Please verify your email address by opening this link:\n\n${actionLink}\n\nIf you did not register on NestDoor, you can ignore this email.`,
        html: `<p>Hi ${escapeHtml(fullName)},</p><p>Welcome to <strong>NestDoor</strong>! Please verify your email address by clicking the link below:</p><p><a href="${actionLink}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Verify Email Address</a></p><p>Or copy this link:<br/><code>${escapeHtml(actionLink)}</code></p>`,
      });

      if (!mailRes.ok) {
        // Roll back unverified user if Nodemailer failed so user can retry cleanly
        if (data.user?.id) {
          await admin.auth.admin.deleteUser(data.user.id);
        }
        return jsonResponse({ error: mailRes.error ?? "Failed to send verification email" }, 500, origin);
      }

      if (data.user?.id) {
        try {
          await admin.from("consent_records").insert({
            user_id: data.user.id,
            consent_type: "terms_privacy",
            accepted: true,
          });
        } catch {
          // Ignore if migrations have not been pushed yet
        }
      }

      return jsonResponse({ ok: true, userId: data.user?.id }, 200, origin);
    }

    if (action === "recovery") {
      const { data, error } = await admin.auth.admin.generateLink({
        type: "recovery",
        email,
        options: { redirectTo },
      });

      // Avoid leaking whether email exists
      if (!error && data?.properties?.action_link) {
        const actionLink = data.properties.action_link;
        const mailRes = await sendEmail({
          to: email,
          subject: "Reset your NestDoor password",
          text: `We received a request to reset your NestDoor password.\n\nOpen this link to choose a new password:\n\n${actionLink}\n\nIf you did not request this, you can safely ignore this email.`,
          html: `<p>We received a request to reset your <strong>NestDoor</strong> password.</p><p><a href="${actionLink}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a></p><p>Or copy this link:<br/><code>${escapeHtml(actionLink)}</code></p>`,
        });
        if (!mailRes.ok) {
          return jsonResponse({ error: mailRes.error ?? "Failed to send reset email" }, 500, origin);
        }
      }

      return jsonResponse({ ok: true }, 200, origin);
    }

    return jsonResponse({ error: "Unsupported action" }, 400, origin);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Invalid request" }, 400, origin);
  }
});
