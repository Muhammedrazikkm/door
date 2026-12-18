# Database Schema & Entity Relationships

Migrations live in `supabase/migrations/202612180001_*.sql` through `202612180008_*.sql` and reproduce the full database from an empty Supabase project.

```mermaid
erDiagram
  profiles ||--o{ properties : owns
  profiles ||--o{ platform_roles : holds
  properties ||--o{ property_contacts : has
  properties ||--o{ property_members : includes
  property_members ||--|| member_permissions : enforces
  properties ||--o{ member_invitations : issues
  properties ||--|| property_settings : configures
  properties ||--o{ property_schedules : schedules
  properties ||--o{ qr_codes : exposes
  qr_codes ||--o{ qr_scan_events : logs
  qr_codes ||--o{ visitor_sessions : starts
  visitor_sessions ||--|| visitor_details : captures
  visitor_sessions ||--|| conversations : opens
  conversations ||--o{ messages : contains
  messages ||--o{ media_attachments : links
  visitor_sessions ||--o{ doorbell_events : rings
  visitor_sessions ||--o{ calls : initiates
  calls ||--o{ call_signaling : negotiates
  visitor_sessions ||--o{ delivery_requests : submits
  properties ||--o{ usage_counters : tracks
  properties ||--|| storage_usage : estimates
```

## Implemented Tables (40)

- **Identity & Access:** `profiles`, `platform_roles`, `consent_records`
- **Properties & Family:** `properties`, `property_contacts`, `property_members`, `member_permissions`, `member_invitations`, `property_settings`, `property_schedules`, `quick_replies`
- **QR & Visitors:** `qr_codes`, `qr_scan_events`, `visitor_sessions`, `visitor_details`, `blocked_visitors`
- **Messaging & Media:** `conversations`, `conversation_participants`, `messages`, `message_receipts`, `media_attachments`
- **Doorbell, Calls & Deliveries:** `doorbell_events`, `calls`, `call_participants`, `call_events`, `call_signaling`, `delivery_requests`, `delivery_events`
- **Notifications, Security & Governance:** `notifications`, `notification_preferences`, `push_subscriptions`, `abuse_reports`, `rate_limit_records`, `usage_counters`, `storage_usage`, `retention_policies`, `system_settings`, `announcements`, `audit_logs`, `contact_messages`

All timestamps are stored in UTC (`timestamptz`) and formatted in the user's selected time zone in the UI.
