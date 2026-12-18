# Security & Row Level Security (RLS)

## Key Security Controls

1. **Row Level Security on Every Table:** Enabled in `supabase/migrations/202612180006_rls_policies.sql`.
2. **Safe `SECURITY DEFINER` Functions:** Every trusted RPC sets `SET search_path = public` (or `public, auth` / `public, extensions`), checks `auth.uid()`, and verifies property membership/permissions before mutating state.
3. **Atomic Call Acceptance:** `accept_call_atomically(p_call_id)` uses `SELECT ... FOR UPDATE` row locking to guarantee only one family member can accept a ringing call.
4. **Private Storage Buckets:** `property-assets`, `visitor-photos`, `voice-messages`, and `video-messages` are all private (`public = false`). Downloads use short-lived signed URLs (`createSignedUrl`) and uploads require pre-authorization via `authorize_media_upload`.
5. **EXIF Stripping & Client Compression:** Photos are re-encoded onto an HTML5 Canvas (`src/services/storage/mediaService.ts`) before upload, stripping GPS and camera EXIF metadata.
6. **Abuse Protection:** Cloudflare Turnstile server-side verification (`verify-turnstile` / `create-visitor-session`), database-backed sliding window rate limiting (`rate_limit_records`), doorbell cooldowns, and session limits.
7. **CSV Formula Injection Prevention:** `sanitizeCsvCell` in `src/utils/csv.ts` neutralizes `=`, `+`, `-`, `@`, `\t`, and `\r` cell prefixes.
8. **HTTP Security Headers:** Configured in `public/_headers` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, HSTS, and Content Security Policy).

## Verification

Automated RLS verification tests covering Owner A, Owner B, Member A, Restricted Member, Visitor A, Visitor B, Anonymous user, and Platform Administrator are provided in `supabase/tests/rls_security_test.sql`.
