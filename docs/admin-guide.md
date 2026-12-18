# Platform Administrator Guide

## Accessing Admin Portal

Navigate to `/admin` while signed in with an account listed in `public.platform_roles`. Users cannot self-assign admin privileges; initial admins must be granted via trusted SQL migration or Supabase SQL Editor (`supabase/seed.sql`).

## Admin Responsibilities

- **Overview (`/admin`):** Monitor aggregate platform totals (users, properties, active QRs, sessions, calls, open reports, estimated storage).
- **Moderation (`/admin/users`, `/admin/qr-codes`, `/admin/abuse`):** Review abuse reports, disable abusive QR codes, or suspend abusive user accounts. Private messages and media remain inaccessible by default.
- **Usage, Storage & Cleanup (`/admin/usage`, `/admin/storage`, `/admin/settings`):** Inspect `system_settings.limits`, review `retention_policies`, and trigger `cleanup-expired-data` manually if needed.
- **Audit Logs (`/admin/audit-logs`):** Review security and administrative actions.
