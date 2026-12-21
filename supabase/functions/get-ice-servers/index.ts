import { getCorsHeaders, jsonResponse } from "../_shared/cors.ts";
import { createUserClient } from "../_shared/supabase.ts";

interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const DEFAULT_STUN_SERVERS: IceServerEntry[] = [
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.l.google.com:19302" },
];

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(origin) });

  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader) return jsonResponse({ error: "Missing authorization header" }, 401, origin);

    const userClient = createUserClient(authHeader);
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return jsonResponse({ error: "Unauthorized" }, 401, origin);

    const iceServers: IceServerEntry[] = [...DEFAULT_STUN_SERVERS];
    let turnProvider: "none" | "cloudflare" | "metered" | "static" = "none";

    // Option 1: Cloudflare Realtime TURN (1 TB/month free tier)
    const cfKeyId = Deno.env.get("CLOUDFLARE_TURN_KEY_ID");
    const cfApiToken = Deno.env.get("CLOUDFLARE_TURN_API_TOKEN");
    if (cfKeyId && cfApiToken) {
      try {
        const cfRes = await fetch(
          `https://rtc.live.cloudflare.com/v1/turn/keys/${cfKeyId}/credentials/generate-ice-servers`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cfApiToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ ttl: 3600 }),
          },
        );
        if (cfRes.ok) {
          const cfJson = (await cfRes.json()) as { iceServers?: IceServerEntry[] };
          if (Array.isArray(cfJson.iceServers) && cfJson.iceServers.length > 0) {
            iceServers.push(...cfJson.iceServers);
            turnProvider = "cloudflare";
          }
        }
      } catch {
        // Keep STUN fallback if provider fetch temporarily fails
      }
    }

    // Option 2: Metered.ca Free TURN / Open Relay (no credit card required)
    if (turnProvider === "none") {
      const meteredDomain = Deno.env.get("METERED_DOMAIN");
      const meteredKey = Deno.env.get("METERED_SECRET_KEY");
      if (meteredDomain && meteredKey) {
        try {
          const mRes = await fetch(
            `https://${meteredDomain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredKey)}`,
          );
          if (mRes.ok) {
            const mServers = (await mRes.json()) as IceServerEntry[];
            if (Array.isArray(mServers) && mServers.length > 0) {
              iceServers.push(...mServers);
              turnProvider = "metered";
            }
          }
        } catch {
          // Keep STUN fallback
        }
      }
    }

    // Option 3: Static TURN / Open Relay / self-hosted coturn credentials
    if (turnProvider === "none") {
      const turnUrls = Deno.env.get("TURN_URLS") ?? Deno.env.get("TURN_URL");
      const turnUser = Deno.env.get("TURN_USERNAME");
      const turnPass = Deno.env.get("TURN_CREDENTIAL");
      if (turnUrls && turnUser && turnPass) {
        const urls = turnUrls.split(",").map((u) => u.trim()).filter(Boolean);
        if (urls.length > 0) {
          iceServers.push({ urls, username: turnUser, credential: turnPass });
          turnProvider = "static";
        }
      }
    }

    return jsonResponse({ iceServers, turnProvider }, 200, origin);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Failed to load ICE servers" }, 500, origin);
  }
});
