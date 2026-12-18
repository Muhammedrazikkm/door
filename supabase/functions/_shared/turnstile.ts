export async function verifyTurnstileToken(token: string | undefined, remoteIp?: string): Promise<{ ok: boolean; error?: string }> {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  const allowDevBypass = Deno.env.get("ALLOW_DEV_CAPTCHA_BYPASS") === "true";

  if (!secret) {
    if (allowDevBypass) {
      return { ok: true };
    }
    return { ok: false, error: "Turnstile secret key is not configured on the server" };
  }

  if (!token || token.trim().length === 0) {
    return { ok: false, error: "Missing CAPTCHA verification token" };
  }

  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (remoteIp) form.append("remoteip", remoteIp);

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });

  if (!res.ok) {
    return { ok: false, error: "CAPTCHA verification request failed" };
  }

  const data = await res.json();
  if (!data.success) {
    return { ok: false, error: "CAPTCHA challenge failed" };
  }
  return { ok: true };
}
