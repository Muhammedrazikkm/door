# Testing & Real-Device Verification Guide

## Automated Test Suites

1. **TypeScript & Lint:** `npm run typecheck` and `npm run lint`
2. **Unit & Component Tests (Vitest + RTL):** `npm run test` (and `npm run test:coverage`)
3. **End-to-End Smoke Tests (Playwright):** `npm run test:e2e`
4. **Database RLS Security Tests:** Execute `supabase/tests/rls_security_test.sql` against a local or staging Supabase Postgres instance (`supabase start` + `psql`).

## Real-Device Manual Testing Checklist

Because real mobile hardware and cross-carrier NAT behavior cannot be simulated in headless browsers, verify on physical devices before production announcement:

1. **Android Chrome + Desktop Chrome (Different Networks):**
   - Scan a printed QR poster -> submit visitor form -> ring doorbell -> confirm homeowner receives notification.
   - Start live audio call -> accept on desktop -> verify two-way audio -> end call and confirm microphone indicator turns off.
   - Start live video call -> test front/rear camera toggle -> test mute/camera-off -> test ICE fallback if on strict cellular NAT.
2. **iPhone Safari (iOS 16.4+):**
   - Add NestDoor PWA to Home Screen -> enable Web Push under Dashboard → Devices & Push -> test background notification delivery.
   - Test visitor voice recording, video recording, and camera photo upload.
3. **RTL & Multilingual Poster Print Test:**
   - Generate Arabic (`ar`) and Malayalam (`ml`) A4 posters -> export PDF -> print -> verify QR code scans cleanly with phone camera.
