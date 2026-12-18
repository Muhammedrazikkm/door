import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export async function checkRateLimit(
  adminClient: SupabaseClient,
  scopeKey: string,
  actionType: string,
  maxAttempts: number,
  windowMinutes = 10,
): Promise<{ allowed: boolean; current: number }> {
  const windowStart = new Date();
  windowStart.setMinutes(Math.floor(windowStart.getMinutes() / windowMinutes) * windowMinutes, 0, 0);
  const expiresAt = new Date(windowStart.getTime() + windowMinutes * 60_000);

  const { data: existing } = await adminClient
    .from("rate_limit_records")
    .select("id, attempt_count")
    .eq("scope_key", scopeKey)
    .eq("action_type", actionType)
    .eq("window_start", windowStart.toISOString())
    .maybeSingle();

  if (!existing) {
    await adminClient.from("rate_limit_records").insert({
      scope_key: scopeKey,
      action_type: actionType,
      attempt_count: 1,
      window_start: windowStart.toISOString(),
      expires_at: expiresAt.toISOString(),
    });
    return { allowed: true, current: 1 };
  }

  if (existing.attempt_count >= maxAttempts) {
    return { allowed: false, current: existing.attempt_count };
  }

  const next = existing.attempt_count + 1;
  await adminClient
    .from("rate_limit_records")
    .update({ attempt_count: next })
    .eq("id", existing.id);

  return { allowed: true, current: next };
}
