-- NestDoor Migration 0002: Core Users, Platform Roles, Properties, Members, Settings

-- 1. profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text,
  email_verified boolean NOT NULL DEFAULT false,
  country_code text NOT NULL DEFAULT '+91',
  mobile_number text,
  mobile_verified boolean NOT NULL DEFAULT false,
  preferred_language public.app_language NOT NULL DEFAULT 'en',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  avatar_path text,
  is_anonymous boolean NOT NULL DEFAULT false,
  is_suspended boolean NOT NULL DEFAULT false,
  suspension_reason text,
  suspended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_profiles_email ON public.profiles(email) WHERE email IS NOT NULL;
CREATE INDEX idx_profiles_suspended ON public.profiles(is_suspended) WHERE is_suspended = true;

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. platform_roles (never self-assigned; managed via SQL/migration/service role only)
CREATE TABLE public.platform_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.platform_role_type NOT NULL DEFAULT 'admin',
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(user_id, role)
);

CREATE INDEX idx_platform_roles_user ON public.platform_roles(user_id);

-- 3. properties
CREATE TABLE public.properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  property_type public.property_type NOT NULL DEFAULT 'house',
  owner_display_name text NOT NULL CHECK (char_length(trim(owner_display_name)) BETWEEN 1 AND 100),
  primary_country_code text NOT NULL DEFAULT '+91',
  primary_contact_number text,
  primary_email text,
  country text NOT NULL DEFAULT 'India',
  state text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  address_line text,
  postal_code text,
  image_path text,
  logo_path text,
  preferred_language public.app_language NOT NULL DEFAULT 'en',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  welcome_message text NOT NULL DEFAULT 'Welcome! Please ring the doorbell or leave a message below.',
  unavailable_message text NOT NULL DEFAULT 'We are currently unable to answer live calls. Please leave a message or delivery note.',
  delivery_instructions text NOT NULL DEFAULT 'Please follow the instructions sent in chat before leaving any parcel.',
  is_active boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_properties_owner ON public.properties(owner_id);
CREATE INDEX idx_properties_active ON public.properties(is_active, is_archived);

CREATE TRIGGER trg_properties_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. property_contacts
CREATE TABLE public.property_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  contact_name text NOT NULL CHECK (char_length(trim(contact_name)) BETWEEN 1 AND 100),
  relationship_or_designation text NOT NULL DEFAULT 'Family',
  country_code text NOT NULL DEFAULT '+91',
  mobile_number text,
  email text,
  is_primary boolean NOT NULL DEFAULT false,
  notify_enabled boolean NOT NULL DEFAULT true,
  display_publicly boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_property_contacts_property ON public.property_contacts(property_id);

CREATE TRIGGER trg_property_contacts_updated_at
  BEFORE UPDATE ON public.property_contacts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. property_members
CREATE TABLE public.property_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  relationship public.member_relationship NOT NULL DEFAULT 'relative',
  custom_relationship text,
  display_name text NOT NULL,
  is_owner boolean NOT NULL DEFAULT false,
  is_primary_recipient boolean NOT NULL DEFAULT false,
  is_available boolean NOT NULL DEFAULT true,
  is_suspended boolean NOT NULL DEFAULT false,
  notification_preference jsonb NOT NULL DEFAULT '{"doorbell": true, "calls": true, "messages": true, "deliveries": true}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(property_id, user_id)
);

CREATE INDEX idx_property_members_property ON public.property_members(property_id);
CREATE INDEX idx_property_members_user ON public.property_members(user_id);

CREATE TRIGGER trg_property_members_updated_at
  BEFORE UPDATE ON public.property_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. member_permissions
CREATE TABLE public.member_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL UNIQUE REFERENCES public.property_members(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  receive_notifications boolean NOT NULL DEFAULT true,
  answer_audio_calls boolean NOT NULL DEFAULT true,
  answer_video_calls boolean NOT NULL DEFAULT true,
  send_text_replies boolean NOT NULL DEFAULT true,
  view_visitor_history boolean NOT NULL DEFAULT true,
  view_recorded_media boolean NOT NULL DEFAULT true,
  manage_deliveries boolean NOT NULL DEFAULT true,
  manage_qr_codes boolean NOT NULL DEFAULT false,
  manage_property_settings boolean NOT NULL DEFAULT false,
  invite_members boolean NOT NULL DEFAULT false,
  export_reports boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_member_permissions_property ON public.member_permissions(property_id);

CREATE TRIGGER trg_member_permissions_updated_at
  BEFORE UPDATE ON public.member_permissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. member_invitations
CREATE TABLE public.member_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  invited_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitee_name text NOT NULL,
  invitee_email text,
  relationship public.member_relationship NOT NULL DEFAULT 'relative',
  custom_relationship text,
  token_hash text NOT NULL UNIQUE,
  status public.invitation_status NOT NULL DEFAULT 'pending',
  assigned_permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  accepted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (timezone('utc', now()) + interval '7 days'),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_member_invitations_property ON public.member_invitations(property_id);
CREATE INDEX idx_member_invitations_status ON public.member_invitations(status, expires_at);

CREATE TRIGGER trg_member_invitations_updated_at
  BEFORE UPDATE ON public.member_invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. property_settings
CREATE TABLE public.property_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL UNIQUE REFERENCES public.properties(id) ON DELETE CASCADE,
  availability_mode public.availability_mode NOT NULL DEFAULT 'available',
  call_routing_mode public.call_routing_mode NOT NULL DEFAULT 'simultaneous',
  selected_member_ids uuid[] NOT NULL DEFAULT '{}',
  enable_doorbell boolean NOT NULL DEFAULT true,
  enable_text_messages boolean NOT NULL DEFAULT true,
  enable_audio_calls boolean NOT NULL DEFAULT true,
  enable_video_calls boolean NOT NULL DEFAULT true,
  enable_voice_messages boolean NOT NULL DEFAULT true,
  enable_video_messages boolean NOT NULL DEFAULT true,
  enable_photo_messages boolean NOT NULL DEFAULT true,
  enable_delivery_mode boolean NOT NULL DEFAULT true,
  max_call_duration_seconds integer NOT NULL DEFAULT 600 CHECK (max_call_duration_seconds BETWEEN 60 AND 3600),
  ring_timeout_seconds integer NOT NULL DEFAULT 45 CHECK (ring_timeout_seconds BETWEEN 15 AND 120),
  doorbell_cooldown_seconds integer NOT NULL DEFAULT 30 CHECK (doorbell_cooldown_seconds BETWEEN 5 AND 300),
  visitor_session_duration_minutes integer NOT NULL DEFAULT 60 CHECK (visitor_session_duration_minutes BETWEEN 10 AND 480),
  max_video_resolution text NOT NULL DEFAULT '480p' CHECK (max_video_resolution IN ('360p', '480p', '720p')),
  auto_reply_enabled boolean NOT NULL DEFAULT false,
  auto_reply_message text,
  show_notification_preview boolean NOT NULL DEFAULT false,
  require_visitor_phone boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_property_settings_updated_at
  BEFORE UPDATE ON public.property_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. property_schedules
CREATE TABLE public.property_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  is_enabled boolean NOT NULL DEFAULT true,
  start_time time NOT NULL DEFAULT '08:00',
  end_time time NOT NULL DEFAULT '21:00',
  mode_during_window public.availability_mode NOT NULL DEFAULT 'available',
  mode_outside_window public.availability_mode NOT NULL DEFAULT 'messages_only',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(property_id, day_of_week)
);

CREATE TRIGGER trg_property_schedules_updated_at
  BEFORE UPDATE ON public.property_schedules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. quick_replies
CREATE TABLE public.quick_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid REFERENCES public.properties(id) ON DELETE CASCADE,
  language public.app_language NOT NULL DEFAULT 'en',
  label text NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 80),
  message_text text NOT NULL CHECK (char_length(trim(message_text)) BETWEEN 1 AND 500),
  sort_order integer NOT NULL DEFAULT 0,
  is_system_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_quick_replies_property ON public.quick_replies(property_id);

-- 11. consent_records
CREATE TABLE public.consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  consent_type text NOT NULL CHECK (consent_type IN ('terms_privacy', 'visitor_privacy', 'push_notifications', 'media_recording')),
  policy_version text NOT NULL DEFAULT '2026-01',
  accepted boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_consent_records_user ON public.consent_records(user_id);
