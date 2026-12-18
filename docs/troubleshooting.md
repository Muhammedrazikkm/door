# Troubleshooting Guide

- **"Supabase Configuration Required" banner appears:** Ensure `.env` (or Cloudflare Pages env vars) contains `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then rebuild.
- **Visitor cannot start session ("Anonymous sign-ins disabled"):** Enable *Allow anonymous sign-ins* in Supabase Dashboard → *Authentication → Settings*.
- **Live WebRTC call fails on mobile data:** Direct P2P WebRTC may be blocked by carrier symmetric NAT when `VITE_ENABLE_TURN=false`. Use the automatic fallback to Voice Message or Text Chat, or configure an optional TURN server.
- **Camera or microphone permission denied:** Ensure the site is served over HTTPS (or `localhost`), then allow Camera/Microphone in browser site settings.
- **iPhone does not prompt for Push Notifications:** Add NestDoor to the iOS Home Screen via Safari *Share → Add to Home Screen* first.
- **QR code does not scan when printed:** Ensure high contrast (dark QR on white background), avoid shrinking below 70% scale, and preserve the quiet zone margin.
