-- NestDoor Migration 0003: QR Codes, Visitor Sessions, Conversations, Messages, Media

-- 12. qr_codes
CREATE TABLE public.qr_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  public_id text NOT NULL UNIQUE CHECK (public_id ~ '^[A-Za-z0-9_-]{12,32}$'),
  label text NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 80),
  entrance_type public.entrance_type NOT NULL DEFAULT 'front_door',
  custom_entrance_name text,
  entrance_welcome_message text,
  enabled_methods jsonb NOT NULL DEFAULT '{"doorbell": true, "text": true, "audio": true, "video": true, "voice": true, "video_message": true, "photo": true, "delivery": true}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  disabled_reason text,
  revoked_at timestamptz,
  scan_count bigint NOT NULL DEFAULT 0,
  last_scanned_at timestamptz,
  poster_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_qr_codes_property ON public.qr_codes(property_id);
CREATE INDEX idx_qr_codes_public_id ON public.qr_codes(public_id);

CREATE TRIGGER trg_qr_codes_updated_at
  BEFORE UPDATE ON public.qr_codes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 13. qr_scan_events
CREATE TABLE public.qr_scan_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_code_id uuid NOT NULL REFERENCES public.qr_codes(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  language_selected public.app_language DEFAULT 'en',
  client_hint text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_qr_scan_events_qr ON public.qr_scan_events(qr_code_id, created_at DESC);
CREATE INDEX idx_qr_scan_events_property ON public.qr_scan_events(property_id, created_at DESC);

-- 14. visitor_sessions
CREATE TABLE public.visitor_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  qr_code_id uuid NOT NULL REFERENCES public.qr_codes(id) ON DELETE CASCADE,
  visitor_auth_uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status public.visitor_session_status NOT NULL DEFAULT 'active',
  purpose public.visit_purpose NOT NULL DEFAULT 'personal_visit',
  language public.app_language NOT NULL DEFAULT 'en',
  client_fingerprint_hash text,
  turnstile_verified boolean NOT NULL DEFAULT false,
  doorbell_count integer NOT NULL DEFAULT 0,
  message_count integer NOT NULL DEFAULT 0,
  call_count integer NOT NULL DEFAULT 0,
  attachment_count integer NOT NULL DEFAULT 0,
  last_activity_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '60 minutes'),
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_visitor_sessions_property ON public.visitor_sessions(property_id, created_at DESC);
CREATE INDEX idx_visitor_sessions_qr ON public.visitor_sessions(qr_code_id, created_at DESC);
CREATE INDEX idx_visitor_sessions_auth_uid ON public.visitor_sessions(visitor_auth_uid);
CREATE INDEX idx_visitor_sessions_status_exp ON public.visitor_sessions(status, expires_at);

CREATE TRIGGER trg_visitor_sessions_updated_at
  BEFORE UPDATE ON public.visitor_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 15. visitor_details
CREATE TABLE public.visitor_details (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE REFERENCES public.visitor_sessions(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 100),
  country_code text,
  mobile_number text,
  email text,
  purpose_description text CHECK (purpose_description IS NULL OR char_length(purpose_description) <= 500),
  privacy_consent_accepted boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_visitor_details_property ON public.visitor_details(property_id, created_at DESC);

-- 16. conversations
CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  qr_code_id uuid NOT NULL REFERENCES public.qr_codes(id) ON DELETE CASCADE,
  session_id uuid NOT NULL UNIQUE REFERENCES public.visitor_sessions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'archived')),
  assigned_member_id uuid REFERENCES public.property_members(id) ON DELETE SET NULL,
  last_message_at timestamptz,
  last_message_preview text,
  unread_owner_count integer NOT NULL DEFAULT 0,
  unread_visitor_count integer NOT NULL DEFAULT 0,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_conversations_property ON public.conversations(property_id, last_message_at DESC NULLS LAST);
CREATE INDEX idx_conversations_session ON public.conversations(session_id);

CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 17. conversation_participants
CREATE TABLE public.conversation_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  participant_role text NOT NULL CHECK (participant_role IN ('visitor', 'owner', 'member')),
  joined_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  last_read_at timestamptz,
  UNIQUE(conversation_id, user_id)
);

CREATE INDEX idx_conv_participants_user ON public.conversation_participants(user_id);

-- 18. messages
CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('visitor', 'member', 'system')),
  sender_display_name text NOT NULL,
  message_type public.message_type NOT NULL DEFAULT 'text',
  body text CHECK (body IS NULL OR char_length(body) <= 2000),
  client_idempotency_key text,
  is_deleted boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  reported_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX idx_messages_idempotency ON public.messages(conversation_id, client_idempotency_key)
  WHERE client_idempotency_key IS NOT NULL;
CREATE INDEX idx_messages_conversation_created ON public.messages(conversation_id, created_at ASC);
CREATE INDEX idx_messages_property_created ON public.messages(property_id, created_at DESC);

-- 19. message_receipts
CREATE TABLE public.message_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  delivered_at timestamptz,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(message_id, recipient_user_id)
);

CREATE INDEX idx_message_receipts_recipient ON public.message_receipts(recipient_user_id);

-- 20. media_attachments
CREATE TABLE public.media_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.visitor_sessions(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  uploader_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  media_kind text NOT NULL CHECK (media_kind IN ('voice', 'video', 'photo')),
  bucket_name text NOT NULL CHECK (bucket_name IN ('visitor-photos', 'voice-messages', 'video-messages')),
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  caption text CHECK (caption IS NULL OR char_length(caption) <= 300),
  upload_status text NOT NULL DEFAULT 'authorized' CHECK (upload_status IN ('authorized', 'uploaded', 'failed', 'expired', 'deleted')),
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '7 days'),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_media_attachments_property ON public.media_attachments(property_id, created_at DESC);
CREATE INDEX idx_media_attachments_message ON public.media_attachments(message_id);
CREATE INDEX idx_media_attachments_expires ON public.media_attachments(expires_at, upload_status);

CREATE TRIGGER trg_media_attachments_updated_at
  BEFORE UPDATE ON public.media_attachments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
