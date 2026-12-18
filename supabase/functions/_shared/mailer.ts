import nodemailer from "npm:nodemailer@6.10.0";

export interface MailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(Deno.env.get("SMTP_USER") && Deno.env.get("SMTP_PASS"));
}

export async function sendEmail(opts: MailOptions): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const host = Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com";
  const port = Number(Deno.env.get("SMTP_PORT") ?? "465");
  const secure = (Deno.env.get("SMTP_SECURE") ?? (port === 465 ? "true" : "false")) === "true";
  const user = Deno.env.get("SMTP_USER")?.trim();
  const pass = Deno.env.get("SMTP_PASS")?.replace(/\s+/g, "");
  const from = Deno.env.get("SMTP_FROM") ?? (user ? `NestDoor <${user}>` : "NestDoor <razikcet@gmail.com>");

  if (!user || !pass) {
    return {
      ok: false,
      error: "SMTP credentials (SMTP_USER and SMTP_PASS) are not configured in Supabase secrets.",
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });

    const info = await transporter.sendMail({
      from,
      to: opts.to,
      replyTo: opts.replyTo,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });

    return { ok: true, messageId: info.messageId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to send email via Nodemailer",
    };
  }
}
