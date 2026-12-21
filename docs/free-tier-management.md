# Free-Tier Usage Management & Retention

NestDoor enforces configurable application-level defaults in `system_settings.limits` and `src/constants/limits.ts` to protect free-tier resources without hardcoded provider guarantees:

| Resource | Default Limit | Configurable Location |
|---|---|---|
| Text message length | 2,000 characters | `system_settings.limits` |
| Voice note | 60s / 1 MB | `system_settings.limits` |
| Video note | 30s / 5 MB (480p) | `system_settings.limits` |
| Photo message | 500 KB target / 1 MB max | `mediaService.ts` & storage bucket |
| Live call duration | 10 minutes (45s ring timeout) | `property_settings` |
| Account media storage | 100 MB per user (across owned properties) | `system_settings.limits` |
| Media retention | 7 days (auto-deleted via `cleanup-expired-data`) | `retention_policies` |
| Text history retention | 90 days | `retention_policies` |

**Important:** Application counters (`storage_usage`, `usage_counters`) provide estimates only. Administrators must periodically monitor actual database, storage, egress, and MAU metrics directly inside the **Supabase Dashboard** and **Cloudflare Analytics Dashboard**.
