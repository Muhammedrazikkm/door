import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabase.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
import { checkRateLimit } from "../_shared/rateLimit.ts";
import { isSmtpConfigured, sendEmail } from "../_shared/mailer.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405, origin);

  try {
    const body = await req.json();
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "unknown";

    const captcha = await verifyTurnstileToken(body.turnstileToken, ip);
    if (!captcha.ok) {
      return jsonResponse({ error: captcha.error ?? "CAPTCHA verification failed" }, 400, origin);
    }

    const admin = createServiceClient();
    const rl = await checkRateLimit(admin, `contact:${ip}`, "contact_form", 5, 60);
    if (!rl.allowed) {
      return jsonResponse({ error: "Too many submissions. Please try again later." }, 429, origin);
    }

    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim();
    const subject = String(body.subject ?? "").trim();
    const message = String(body.message ?? "").trim();

    const { error } = await admin.from("contact_messages").insert({
      name,
      email,
      subject,
      message,
    });

    if (error) return jsonResponse({ error: error.message }, 400, origin);

    const recipientEmail = Deno.env.get("CONTACT_RECIPIENT_EMAIL") ?? "nestmategroup@gmail.com";
    let emailForwarded = false;

    if (isSmtpConfigured()) {
      const mailRes = await sendEmail({
        to: recipientEmail,
        replyTo: email,
        subject: `[NestDoor Contact] ${subject}`,
        text: `New contact message on NestDoor\n\nFrom: ${name} <${email}>\nSubject: ${subject}\n\n${message}`,
      });
      emailForwarded = mailRes.ok;
    }

    return jsonResponse({ ok: true, emailForwarded, recipientEmail }, 200, origin);
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400, origin);
  }
});
