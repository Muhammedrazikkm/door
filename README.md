# NestDoor – Smart QR Doorbell & Visitor Communication Platform

**Tagline:** Never miss a visitor, even when you're away.  
**Production Domain:** `https://door.nestmategroup.online`

NestDoor turns any printed entrance QR code into a privacy-first digital doorbell and visitor communication system with zero dedicated physical hardware and zero paid messaging/SMS/TURN requirements.

## Core Capabilities

- **Digital Doorbell:** Instant notifications with configurable cooldown, acknowledgement, and quick replies.
- **Visitor Portal (Zero App Install):** Visitors scan a QR code, enter their mandatory name & visit purpose (phone/email optional), and connect from any mobile browser.
- **Real-Time Text Chat:** Two-way messaging via Supabase Realtime private channels with typing indicators, quick replies, retry queue, and IndexedDB draft persistence.
- **Live Audio & Video Calls:** Browser-to-browser WebRTC peer-to-peer audio and adaptive 480p video calling with atomic single-responder locking and automatic async fallback.
- **Recorded Voice, Video & Photo Notes:** `MediaRecorder` voice (60s / 1 MB) & video (30s / 5 MB) notes plus compressed EXIF-stripped photos (500 KB target) stored in private Supabase buckets.
- **Delivery Mode:** Dedicated courier/parcel/food drop-off workflow and resident instructions.
- **Multi-Property & Family Roles:** Multiple properties, multiple entrance QR codes, expiring invite links, and 11 granular permissions per member.
- **Printable Poster Designer:** Customizable A4/A5/A6/Letter/Custom posters with PNG/PDF export and English, Malayalam, Hindi, and Arabic (RTL) support.
- **PWA & Web Push:** Installable Progressive Web App with Workbox Service Worker, offline screen, and VAPID Web Push.

## Quick Start

```bash
npm install
cp .env.example .env
# Fill in VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, and optional VITE_TURNSTILE_SITE_KEY / VITE_VAPID_PUBLIC_KEY
npm run dev
```

## Development Scripts

- `npm run dev` — Start Vite development server
- `npm run build` — Run TypeScript project build (`tsc -b`) and Vite production bundle (`dist/`)
- `npm run preview` — Preview production build locally
- `npm run lint` — Run ESLint across `src/`
- `npm run typecheck` — Strict TypeScript type checking
- `npm run test` — Run Vitest unit and component tests
- `npm run test:coverage` — Run Vitest with V8 coverage report
- `npm run test:e2e` — Run Playwright end-to-end tests
- `npm run db:types` — Regenerate `src/types/database.ts` via Supabase CLI

## Documentation Index

- [Architecture Overview](docs/architecture.md)
- [Database Schema & ER Diagram](docs/database-schema.md)
- [Security & RLS Model](docs/security.md)
- [Supabase Setup Guide](docs/supabase-setup.md)
- [Cloudflare Pages Deployment](docs/cloudflare-deployment.md)
- [WebRTC Calling & Fallback Guide](docs/webrtc-guide.md)
- [Web Push & Notification Setup](docs/notification-setup.md)
- [PWA Installation & Offline Guide](docs/pwa-guide.md)
- [Free-Tier Usage & Retention Management](docs/free-tier-management.md)
- [Testing & Real-Device Verification](docs/testing-guide.md)
- [Homeowner & Visitor User Guide](docs/user-guide.md)
- [Platform Admin Guide](docs/admin-guide.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Final Feature Completion Audit](docs/feature-matrix.md)
