# NestDoor System Architecture

NestDoor is engineered as a zero-server-cost static SPA hosted on Cloudflare Pages backed by Supabase Free Tier services and direct peer-to-peer WebRTC media channels.

```mermaid
flowchart LR
  Visitor["Visitor Mobile Browser\n(/visit/:publicQrId)"] -->|"HTTPS + Turnstile"| CF["Cloudflare Pages\nStatic SPA + Headers"]
  Owner["Homeowner / Family PWA\n(/dashboard)"] -->|"HTTPS + VAPID Push"| CF
  Visitor -->|"Auth (Anonymous) + RPC + Realtime"| Supa["Supabase Free Tier\nPostgreSQL + RLS + Edge Functions"]
  Owner -->|"Auth (Email/OAuth) + RPC + Realtime"| Supa
  Visitor <-->|"SDP Offer/Answer + ICE via call_signaling"| Supa
  Visitor <-->|"Direct Peer-to-Peer Audio/Video (STUN)"| Owner
  Visitor -->|"Signed Upload -> Private Buckets"| Storage["Supabase Private Storage\n(7-day media retention)"]
  Owner -->|"Short-lived Signed Download URLs"| Storage
```

## Key Architectural Principles

1. **Zero Dedicated Backend Server:** All business logic requiring elevated trust resides in PostgreSQL `SECURITY DEFINER` RPCs and Deno-based Supabase Edge Functions (`supabase/functions/`).
2. **Strict Tenant Isolation:** Every table enables Row Level Security (RLS). Visitors authenticate via Supabase Anonymous Auth and can only read/write their own `visitor_sessions` and `conversations`.
3. **Privacy by Default:** QR codes embed only a 16-character cryptographically random `public_id`. Private phone numbers, email addresses, physical addresses, and occupancy status are never returned by `resolve_public_qr`.
4. **Graceful Degradation:** When WebRTC peer-to-peer ICE fails across restrictive carrier/corporate NAT without a paid TURN server, users immediately transition to recorded voice messages, recorded video messages, and real-time text chat.
