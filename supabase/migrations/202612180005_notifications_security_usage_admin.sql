-- NestDoor Migration 0005: Notifications, Security, Usage Limits, Admin, Audit

-- 28. notifications
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  property_id uuid REFERENCES public.properties(id) ON DELETE CASCADE,
  notification_type public.notification_type NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  deep_link text NOT NULL DEFAULT '/dashboard',
  tag text,
  related_entity_id uuid,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  push_status text NOT NULL DEFAULT 'pending' CHECK (push_status IN ('pending', 'sent', 'skipped', 'failed')),
  push_attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '30 days'),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX idx_notifications_expires ON public.notifications(expires_at);

-- 29. notification_preferences
CREATE TABLE public.notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  enable_web_push boolean NOT NULL DEFAULT true,
  enable_in_app_sound boolean NOT NULL DEFAULT true,
  doorbell_alerts boolean NOT NULL DEFAULT true,
  call_alerts boolean NOT NULL DEFAULT true,
  message_alerts boolean NOT NULL DEFAULT true,
  delivery_alerts boolean NOT NULL DEFAULT true,
  system_alerts boolean NOT NULL DEFAULT true,
  show_lockscreen_preview boolean NOT NULL DEFAULT false,
  quiet_hours_enabled boolean NOT NULL DEFAULT false,
  quiet_hours_start time DEFAULT '22:30',
  quiet_hours_end time DEFAULT '07:00',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 30. push_subscriptions
CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth_key text NOT NULL,
  device_label text NOT NULL DEFAULT 'Web Browser',
  platform text NOT NULL DEFAULT 'web',
  is_active boolean NOT NULL DEFAULT true,
  failure_count integer NOT NULL DEFAULT 0,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_push_subscriptions_user ON public.push_subscriptions(user_id) WHERE is_active = true;

CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 31. blocked_visitors
CREATE TABLE public.blocked_visitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  blocked_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  visitor_auth_uid uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  client_fingerprint_hash text,
  visitor_name_snapshot text,
  reason text NOT NULL DEFAULT 'Blocked by property owner',
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_blocked_visitors_property ON public.blocked_visitors(property_id, is_active);

-- 32. abuse_reports
CREATE TABLE public.abuse_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reporter_role text NOT NULL CHECK (reporter_role IN ('visitor', 'owner', 'member')),
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  qr_code_id uuid REFERENCES public.qr_codes(id) ON DELETE SET NULL,
  session_id uuid REFERENCES public.visitor_sessions(id) ON DELETE SET NULL,
  message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('spam', 'harassment', 'inappropriate_media', 'fraud', 'fake_qr', 'other')),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved', 'dismissed')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_abuse_reports_status ON public.abuse_reports(status, created_at DESC);

CREATE TRIGGER trg_abuse_reports_updated_at
  BEFORE UPDATE ON public.abuse_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 33. rate_limit_records
CREATE TABLE public.rate_limit_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_key text NOT NULL,
  action_type text NOT NULL,
  attempt_count integer NOT NULL DEFAULT 1,
  window_start timestamptz NOT NULL DEFAULT timezone('utc', now()),
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '1 hour'),
  UNIQUE(scope_key, action_type, window_start)
);

CREATE INDEX idx_rate_limit_expires ON public.rate_limit_records(expires_at);

-- 34. usage_counters
CREATE TABLE public.usage_counters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  period_date date NOT NULL DEFAULT (timezone('utc', now())::date),
  visitor_sessions_count integer NOT NULL DEFAULT 0,
  doorbell_events_count integer NOT NULL DEFAULT 0,
  messages_count integer NOT NULL DEFAULT 0,
  calls_count integer NOT NULL DEFAULT 0,
  attachments_count integer NOT NULL DEFAULT 0,
  notifications_sent_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(property_id, period_date)
);

CREATE INDEX idx_usage_counters_property_date ON public.usage_counters(property_id, period_date DESC);

-- 35. storage_usage
CREATE TABLE public.storage_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL UNIQUE REFERENCES public.properties(id) ON DELETE CASCADE,
  estimated_bytes bigint NOT NULL DEFAULT 0 CHECK (estimated_bytes >= 0),
  voice_bytes bigint NOT NULL DEFAULT 0 CHECK (voice_bytes >= 0),
  video_bytes bigint NOT NULL DEFAULT 0 CHECK (video_bytes >= 0),
  photo_bytes bigint NOT NULL DEFAULT 0 CHECK (photo_bytes >= 0),
  property_asset_bytes bigint NOT NULL DEFAULT 0 CHECK (property_asset_bytes >= 0),
  file_count integer NOT NULL DEFAULT 0 CHECK (file_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 36. retention_policies
CREATE TABLE public.retention_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_key text NOT NULL UNIQUE,
  description text NOT NULL,
  retention_days integer NOT NULL CHECK (retention_days BETWEEN 1 AND 3650),
  is_enabled boolean NOT NULL DEFAULT true,
  last_run_at timestamptz,
  last_deleted_count integer NOT NULL DEFAULT 0,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 37. system_settings (platform-wide configurable limits)
CREATE TABLE public.system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text NOT NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 38. announcements
CREATE TABLE public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 5 AND 2000),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'maintenance')),
  target_audience text NOT NULL DEFAULT 'all' CHECK (target_audience IN ('all', 'owners', 'admins')),
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  ends_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_announcements_updated_at
  BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 39. audit_logs
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role text NOT NULL DEFAULT 'user',
  action text NOT NULL,
  target_table text,
  target_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_actor ON public.audit_logs(actor_user_id, created_at DESC);

-- 40. contact_messages (public contact form persistence)
CREATE TABLE public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  email text NOT NULL,
  subject text NOT NULL CHECK (char_length(trim(subject)) BETWEEN 3 AND 200),
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 10 AND 3000),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'archived')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);
