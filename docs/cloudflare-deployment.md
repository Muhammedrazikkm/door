# Cloudflare Pages Deployment Guide

1. **Create Cloudflare Turnstile Widget:**
   - In Cloudflare Dashboard → *Turnstile* → *Add Widget*.
   - Add hostname `door.nestmategroup.online` (and `localhost` for testing).
   - Copy **Site Key** → `VITE_TURNSTILE_SITE_KEY` and **Secret Key** → Supabase secret `TURNSTILE_SECRET_KEY`.
2. **Connect Repository to Cloudflare Pages:**
   - *Workers & Pages → Create → Pages → Connect to Git*.
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. **Configure Environment Variables (Cloudflare Pages):**
   - `VITE_APP_NAME=NestDoor`
   - `VITE_APP_URL=https://door.nestmategroup.online`
   - `VITE_SUPABASE_URL=...`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=...`
   - `VITE_TURNSTILE_SITE_KEY=...`
   - `VITE_VAPID_PUBLIC_KEY=...`
   - `VITE_DEFAULT_LANGUAGE=en`
   - `VITE_DEFAULT_TIMEZONE=Asia/Kolkata`
   - `VITE_ENABLE_AUDIO_CALLS=false`
   - `VITE_ENABLE_VIDEO_CALLS=false`
   - `VITE_ENABLE_WEB_PUSH=true`
   - `VITE_ENABLE_TURN=false`
4. **SPA Fallback & Security Headers:**
   - Already included in `public/_redirects` (`/* /index.html 200`) and `public/_headers`.
5. **Custom Domain:**
   - Under Cloudflare Pages project → *Custom domains* → add `door.nestmategroup.online`.
   - Confirm DNS CNAME record points to `<project>.pages.dev` with HTTPS Full (Strict) enabled.
6. **Post-Deploy Verification:**
   - Verify `/manifest.webmanifest` and `/sw.js` load over HTTPS.
   - Verify camera/microphone permissions work on `/visit/...` and `/dashboard/calls`.
