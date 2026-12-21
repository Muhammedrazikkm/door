export function getCorsHeaders(origin: string | null): Record<string, string> {
  const configured = Deno.env.get("ALLOWED_ORIGINS") ??
    "https://door.nestmategroup.online,http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173";
  const allowed = configured.split(",").map((s) => s.trim()).filter(Boolean);
  const resolvedOrigin = origin && allowed.includes(origin) ? origin : allowed[0] ?? "https://door.nestmategroup.online";

  return {
    "Access-Control-Allow-Origin": resolvedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-idempotency-key",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function jsonResponse(body: unknown, status = 200, origin: string | null = null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(origin),
      "Content-Type": "application/json",
    },
  });
}
