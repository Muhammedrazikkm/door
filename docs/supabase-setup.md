# Supabase Setup Guide (Free Tier)

1. **Create a Supabase Project:** Sign in to Supabase and create a Free Tier project.
2. **Collect Public Client Keys:** From *Project Settings → API*, copy:
   - `Project URL` → `VITE_SUPABASE_URL`
   - `anon / publishable key` → `VITE_SUPABASE_PUBLISHABLE_KEY`
   - *(Never put `service_role` in `VITE_*` variables!)*
3. **Install & Link Supabase CLI:**
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   ```
4. **Apply Database Migrations & Seed Defaults:**
   ```bash
   npx supabase db push
   # Optionally run supabase/seed.sql in the Supabase SQL Editor
   ```
5. **Configure Authentication:**
   - Under *Authentication → Providers → Email*: enable Email signup and Email confirmations.
   - Under *Authentication → Settings*: enable **Allow anonymous sign-ins** (required for frictionless visitor check-in).
   - Under *Authentication → URL Configuration*:
     - Site URL: `https://door.nestmategroup.online`
     - Redirect URLs:
       - `https://door.nestmategroup.online/verify-email`
       - `https://door.nestmategroup.online/reset-password`
       - `http://localhost:5173/verify-email`
       - `http://localhost:5173/reset-password`
   - *Note on Auth Email Limits:* Supabase's built-in email provider has strict hourly rate limits on the Free Tier. For larger deployments, configure a custom SMTP server in *Project Settings → Authentication → SMTP Settings*.
6. **Deploy Edge Functions & Secrets:**
   ```bash
   npx supabase secrets set TURNSTILE_SECRET_KEY=... VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:admin@nestmategroup.online CLEANUP_CRON_SECRET=your-random-secret
   npx supabase functions deploy
   ```
7. **Create Initial Platform Administrator:**
   Register your admin user normally via `/register`, verify email, then run in the Supabase SQL Editor:
   ```sql
   INSERT INTO public.platform_roles (user_id, role)
   SELECT id, 'admin'::public.platform_role_type FROM auth.users WHERE email = 'admin@yourdomain.com';
   ```
8. **Enable Realtime:** In *Database → Replication*, ensure `messages`, `conversations`, `doorbell_events`, `calls`, `call_signaling`, and `delivery_requests` are published to `supabase_realtime`.
9. **Schedule Data Cleanup:** Use Supabase Cron (`pg_cron`) or a free external cron trigger (e.g., Cloudflare Cron Trigger or GitHub Actions schedule) calling `cleanup-expired-data` with header `x-cleanup-secret`.
