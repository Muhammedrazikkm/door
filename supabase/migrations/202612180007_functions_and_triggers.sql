-- NestDoor Migration 0007: Transactional Database Functions & Triggers

-- Auto-create profile & notification preferences on new auth.users row
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_is_anon boolean := COALESCE((NEW.is_anonymous), false);
  v_lang public.app_language := 'en';
BEGIN
  IF (NEW.raw_user_meta_data->>'preferred_language') IN ('en', 'ml', 'hi', 'ar') THEN
    v_lang := (NEW.raw_user_meta_data->>'preferred_language')::public.app_language;
  END IF;

  INSERT INTO public.profiles (
    id, full_name, email, email_verified, country_code, mobile_number, preferred_language, is_anonymous
  ) VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), CASE WHEN v_is_anon THEN 'Visitor' ELSE 'Homeowner' END),
    NEW.email,
    (NEW.email_confirmed_at IS NOT NULL),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'country_code', ''), '+91'),
    NEW.raw_user_meta_data->>'mobile_number',
    v_lang,
    v_is_anon
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    email_verified = EXCLUDED.email_verified;

  IF NOT v_is_anon THEN
    INSERT INTO public.notification_preferences (user_id)
    VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Generate cryptographically random URL-safe public ID
CREATE OR REPLACE FUNCTION public.generate_random_public_id(p_length integer DEFAULT 16)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw bytea := extensions.gen_random_bytes(24);
  v_b64 text;
BEGIN
  v_b64 := replace(replace(replace(encode(v_raw, 'base64'), '+', 'A'), '/', 'B'), '=', '');
  RETURN substr(v_b64, 1, GREATEST(12, LEAST(p_length, 32)));
END;
$$;

-- Create property with owner membership, permissions, settings, schedules, storage row
CREATE OR REPLACE FUNCTION public.create_property_with_defaults(
  p_name text,
  p_property_type public.property_type,
  p_owner_display_name text,
  p_primary_country_code text DEFAULT '+91',
  p_primary_contact_number text DEFAULT NULL,
  p_primary_email text DEFAULT NULL,
  p_country text DEFAULT 'India',
  p_state text DEFAULT '',
  p_city text DEFAULT '',
  p_address_line text DEFAULT NULL,
  p_postal_code text DEFAULT NULL,
  p_preferred_language public.app_language DEFAULT 'en',
  p_timezone text DEFAULT 'Asia/Kolkata',
  p_welcome_message text DEFAULT NULL,
  p_unavailable_message text DEFAULT NULL,
  p_delivery_instructions text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prop_id uuid;
  v_member_id uuid;
  v_max_props integer := 5;
  v_existing_count integer;
  v_is_anon boolean;
  v_is_suspended boolean;
  v_day integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT is_anonymous, is_suspended INTO v_is_anon, v_is_suspended
  FROM public.profiles WHERE id = v_uid;

  IF COALESCE(v_is_anon, true) OR COALESCE(v_is_suspended, false) THEN
    RAISE EXCEPTION 'Account is not authorized to create properties';
  END IF;

  SELECT COALESCE((value->>'max_properties_per_account')::integer, 5)
  INTO v_max_props FROM public.system_settings WHERE key = 'limits';

  SELECT count(*) INTO v_existing_count
  FROM public.properties WHERE owner_id = v_uid AND is_archived = false;

  IF v_existing_count >= v_max_props THEN
    RAISE EXCEPTION 'Maximum property limit (%) reached for free tier', v_max_props;
  END IF;

  INSERT INTO public.properties (
    owner_id, name, property_type, owner_display_name,
    primary_country_code, primary_contact_number, primary_email,
    country, state, city, address_line, postal_code,
    preferred_language, timezone,
    welcome_message, unavailable_message, delivery_instructions
  ) VALUES (
    v_uid, trim(p_name), p_property_type, trim(p_owner_display_name),
    COALESCE(p_primary_country_code, '+91'), p_primary_contact_number, p_primary_email,
    COALESCE(p_country, 'India'), COALESCE(p_state, ''), COALESCE(p_city, ''), p_address_line, p_postal_code,
    COALESCE(p_preferred_language, 'en'), COALESCE(p_timezone, 'Asia/Kolkata'),
    COALESCE(NULLIF(trim(p_welcome_message), ''), 'Welcome! Please ring the doorbell or leave a message below.'),
    COALESCE(NULLIF(trim(p_unavailable_message), ''), 'We are currently unable to answer live calls. Please leave a message or delivery note.'),
    COALESCE(NULLIF(trim(p_delivery_instructions), ''), 'Please follow the instructions sent in chat before leaving any parcel.')
  ) RETURNING id INTO v_prop_id;

  INSERT INTO public.property_members (
    property_id, user_id, relationship, display_name, is_owner, is_primary_recipient
  ) VALUES (
    v_prop_id, v_uid, 'owner', trim(p_owner_display_name), true, true
  ) RETURNING id INTO v_member_id;

  INSERT INTO public.member_permissions (
    member_id, property_id,
    receive_notifications, answer_audio_calls, answer_video_calls, send_text_replies,
    view_visitor_history, view_recorded_media, manage_deliveries, manage_qr_codes,
    manage_property_settings, invite_members, export_reports
  ) VALUES (
    v_member_id, v_prop_id,
    true, true, true, true, true, true, true, true, true, true, true
  );

  INSERT INTO public.property_settings (property_id) VALUES (v_prop_id);
  INSERT INTO public.storage_usage (property_id) VALUES (v_prop_id);

  FOR v_day IN 0..6 LOOP
    INSERT INTO public.property_schedules (property_id, day_of_week) VALUES (v_prop_id, v_day);
  END LOOP;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_table, target_id)
  VALUES (v_uid, 'owner', 'property_created', 'properties', v_prop_id);

  RETURN v_prop_id;
END;
$$;

-- Generate QR code for property
CREATE OR REPLACE FUNCTION public.generate_public_qr_code(
  p_property_id uuid,
  p_label text,
  p_entrance_type public.entrance_type DEFAULT 'front_door',
  p_custom_entrance_name text DEFAULT NULL,
  p_entrance_welcome_message text DEFAULT NULL
)
RETURNS public.qr_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_max_qr integer := 10;
  v_active_count integer;
  v_public_id text;
  v_row public.qr_codes;
BEGIN
  IF NOT public.has_property_permission(p_property_id, 'manage_qr_codes', v_uid) THEN
    RAISE EXCEPTION 'Not authorized to manage QR codes for this property';
  END IF;

  SELECT COALESCE((value->>'max_qr_codes_per_property')::integer, 10)
  INTO v_max_qr FROM public.system_settings WHERE key = 'limits';

  SELECT count(*) INTO v_active_count
  FROM public.qr_codes WHERE property_id = p_property_id AND is_active = true;

  IF v_active_count >= v_max_qr THEN
    RAISE EXCEPTION 'Maximum active QR codes (%) reached for this property', v_max_qr;
  END IF;

  v_public_id := public.generate_random_public_id(16);

  INSERT INTO public.qr_codes (
    property_id, public_id, label, entrance_type, custom_entrance_name,
    entrance_welcome_message, created_by
  ) VALUES (
    p_property_id, v_public_id, trim(p_label), p_entrance_type, p_custom_entrance_name,
    p_entrance_welcome_message, v_uid
  ) RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_table, target_id)
  VALUES (v_uid, 'member', 'qr_created', 'qr_codes', v_row.id);

  RETURN v_row;
END;
$$;

-- Regenerate QR public_id (invalidates old printed QR)
CREATE OR REPLACE FUNCTION public.regenerate_qr_code(p_qr_id uuid)
RETURNS public.qr_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prop_id uuid;
  v_row public.qr_codes;
BEGIN
  SELECT property_id INTO v_prop_id FROM public.qr_codes WHERE id = p_qr_id;
  IF v_prop_id IS NULL OR NOT public.has_property_permission(v_prop_id, 'manage_qr_codes', v_uid) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.qr_codes
  SET public_id = public.generate_random_public_id(16),
      revoked_at = timezone('utc', now()),
      is_active = true,
      disabled_reason = NULL
  WHERE id = p_qr_id
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_table, target_id)
  VALUES (v_uid, 'member', 'qr_regenerated', 'qr_codes', p_qr_id);

  RETURN v_row;
END;
$$;

-- Resolve public QR portal information safely (never returns private contacts, address, or occupancy)
CREATE OR REPLACE FUNCTION public.resolve_public_qr(p_public_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qr public.qr_codes;
  v_prop public.properties;
  v_settings public.property_settings;
  v_live_calls_allowed boolean;
  v_public_contacts jsonb;
BEGIN
  SELECT * INTO v_qr FROM public.qr_codes WHERE public_id = p_public_id;
  IF v_qr.id IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_found');
  END IF;

  SELECT * INTO v_prop FROM public.properties WHERE id = v_qr.property_id;
  IF v_prop.id IS NULL OR v_prop.is_archived = true OR v_prop.is_active = false THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'property_unavailable');
  END IF;

  IF v_qr.is_active = false THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'qr_disabled');
  END IF;

  SELECT * INTO v_settings FROM public.property_settings WHERE property_id = v_prop.id;

  -- Check if live calls are enabled (never reveal physical occupancy)
  v_live_calls_allowed := v_settings.availability_mode = 'available'
    AND v_settings.call_routing_mode <> 'messages_only';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'contact_name', pc.contact_name,
    'relationship', pc.relationship_or_designation,
    'mobile_number', CASE WHEN pc.mobile_number IS NOT NULL THEN pc.country_code || ' ' || pc.mobile_number ELSE NULL END,
    'email', pc.email
  )), '[]'::jsonb) INTO v_public_contacts
  FROM public.property_contacts pc
  WHERE pc.property_id = v_prop.id AND pc.is_active = true AND pc.display_publicly = true;

  -- Record scan event & bump scan count
  UPDATE public.qr_codes SET scan_count = scan_count + 1, last_scanned_at = timezone('utc', now()) WHERE id = v_qr.id;
  INSERT INTO public.qr_scan_events (qr_code_id, property_id, language_selected) VALUES (v_qr.id, v_prop.id, v_prop.preferred_language);

  RETURN jsonb_build_object(
    'valid', true,
    'qr_code_id', v_qr.id,
    'property_id', v_prop.id,
    'property_display_name', v_prop.name,
    'owner_display_name', v_prop.owner_display_name,
    'entrance_label', v_qr.label,
    'entrance_type', v_qr.entrance_type,
    'welcome_message', COALESCE(NULLIF(v_qr.entrance_welcome_message, ''), v_prop.welcome_message),
    'unavailable_message', v_prop.unavailable_message,
    'delivery_instructions', v_prop.delivery_instructions,
    'preferred_language', v_prop.preferred_language,
    'logo_path', v_prop.logo_path,
    'require_visitor_phone', COALESCE(v_settings.require_visitor_phone, false),
    'public_contacts', v_public_contacts,
    'methods', jsonb_build_object(
      'doorbell', v_settings.enable_doorbell AND COALESCE((v_qr.enabled_methods->>'doorbell')::boolean, true),
      'text', v_settings.enable_text_messages AND COALESCE((v_qr.enabled_methods->>'text')::boolean, true),
      'audio', v_live_calls_allowed AND v_settings.enable_audio_calls AND COALESCE((v_qr.enabled_methods->>'audio')::boolean, true),
      'video', v_live_calls_allowed AND v_settings.enable_video_calls AND COALESCE((v_qr.enabled_methods->>'video')::boolean, true),
      'voice', v_settings.enable_voice_messages AND COALESCE((v_qr.enabled_methods->>'voice')::boolean, true),
      'video_message', v_settings.enable_video_messages AND COALESCE((v_qr.enabled_methods->>'video_message')::boolean, true),
      'photo', v_settings.enable_photo_messages AND COALESCE((v_qr.enabled_methods->>'photo')::boolean, true),
      'delivery', v_settings.enable_delivery_mode AND COALESCE((v_qr.enabled_methods->>'delivery')::boolean, true)
    )
  );
END;
$$;

-- Create visitor session (called by authenticated anonymous visitor or Edge Function)
CREATE OR REPLACE FUNCTION public.create_visitor_session(
  p_public_id text,
  p_full_name text,
  p_purpose public.visit_purpose,
  p_country_code text DEFAULT NULL,
  p_mobile_number text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_purpose_description text DEFAULT NULL,
  p_language public.app_language DEFAULT 'en',
  p_turnstile_verified boolean DEFAULT false,
  p_client_fingerprint_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_qr public.qr_codes;
  v_prop public.properties;
  v_settings public.property_settings;
  v_session_id uuid;
  v_conv_id uuid;
  v_blocked boolean := false;
  v_daily_sessions integer := 0;
  v_max_daily integer := 100;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Visitor session requires anonymous auth identity';
  END IF;

  IF char_length(trim(p_full_name)) < 1 THEN
    RAISE EXCEPTION 'Visitor name is required';
  END IF;

  SELECT * INTO v_qr FROM public.qr_codes WHERE public_id = p_public_id AND is_active = true;
  IF v_qr.id IS NULL THEN
    RAISE EXCEPTION 'QR code is invalid or disabled';
  END IF;

  SELECT * INTO v_prop FROM public.properties WHERE id = v_qr.property_id AND is_active = true AND is_archived = false;
  IF v_prop.id IS NULL THEN
    RAISE EXCEPTION 'Property is unavailable';
  END IF;

  SELECT * INTO v_settings FROM public.property_settings WHERE property_id = v_prop.id;

  -- Check visitor blocklist
  SELECT EXISTS (
    SELECT 1 FROM public.blocked_visitors bv
    WHERE bv.property_id = v_prop.id
      AND bv.is_active = true
      AND (bv.expires_at IS NULL OR bv.expires_at > timezone('utc', now()))
      AND (
        bv.visitor_auth_uid = v_uid
        OR (p_client_fingerprint_hash IS NOT NULL AND bv.client_fingerprint_hash = p_client_fingerprint_hash)
      )
  ) INTO v_blocked;

  IF v_blocked THEN
    RAISE EXCEPTION 'Access to this property has been restricted';
  END IF;

  -- Daily usage limit check
  SELECT COALESCE((value->>'max_visitor_sessions_per_day')::integer, 100)
  INTO v_max_daily FROM public.system_settings WHERE key = 'limits';

  SELECT COALESCE(visitor_sessions_count, 0) INTO v_daily_sessions
  FROM public.usage_counters
  WHERE property_id = v_prop.id AND period_date = (timezone('utc', now())::date);

  IF v_daily_sessions >= v_max_daily THEN
    RAISE EXCEPTION 'Daily visitor session limit reached for this property';
  END IF;

  INSERT INTO public.visitor_sessions (
    property_id, qr_code_id, visitor_auth_uid, purpose, language,
    client_fingerprint_hash, turnstile_verified, expires_at
  ) VALUES (
    v_prop.id, v_qr.id, v_uid, p_purpose, COALESCE(p_language, v_prop.preferred_language),
    p_client_fingerprint_hash, p_turnstile_verified,
    timezone('utc', now()) + make_interval(mins => COALESCE(v_settings.visitor_session_duration_minutes, 60))
  ) RETURNING id INTO v_session_id;

  INSERT INTO public.visitor_details (
    session_id, property_id, full_name, country_code, mobile_number, email, purpose_description, privacy_consent_accepted
  ) VALUES (
    v_session_id, v_prop.id, trim(p_full_name), p_country_code, p_mobile_number, p_email, p_purpose_description, true
  );

  INSERT INTO public.conversations (property_id, qr_code_id, session_id)
  VALUES (v_prop.id, v_qr.id, v_session_id)
  RETURNING id INTO v_conv_id;

  INSERT INTO public.conversation_participants (conversation_id, user_id, participant_role)
  VALUES (v_conv_id, v_uid, 'visitor');

  INSERT INTO public.consent_records (user_id, consent_type, accepted, metadata)
  VALUES (v_uid, 'visitor_privacy', true, jsonb_build_object('session_id', v_session_id));

  INSERT INTO public.usage_counters (property_id, period_date, visitor_sessions_count)
  VALUES (v_prop.id, timezone('utc', now())::date, 1)
  ON CONFLICT (property_id, period_date)
  DO UPDATE SET visitor_sessions_count = usage_counters.visitor_sessions_count + 1, updated_at = timezone('utc', now());

  -- Notify authorized members
  INSERT INTO public.notifications (user_id, property_id, notification_type, title, body, deep_link, related_entity_id)
  SELECT pm.user_id, v_prop.id, 'new_visitor',
    'New visitor at ' || v_qr.label,
    trim(p_full_name) || ' checked in (' || replace(p_purpose::text, '_', ' ') || ')',
    '/dashboard/messages/' || v_conv_id::text,
    v_session_id
  FROM public.property_members pm
  JOIN public.member_permissions mp ON mp.member_id = pm.id
  WHERE pm.property_id = v_prop.id AND pm.is_suspended = false AND mp.receive_notifications = true;

  RETURN jsonb_build_object(
    'session_id', v_session_id,
    'conversation_id', v_conv_id,
    'property_id', v_prop.id,
    'qr_code_id', v_qr.id
  );
END;
$$;

-- Submit doorbell event with cooldown & idempotency
CREATE OR REPLACE FUNCTION public.submit_doorbell_event(
  p_session_id uuid,
  p_idempotency_key text DEFAULT NULL
)
RETURNS public.doorbell_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session public.visitor_sessions;
  v_details public.visitor_details;
  v_conv_id uuid;
  v_settings public.property_settings;
  v_qr public.qr_codes;
  v_last_ring timestamptz;
  v_existing public.doorbell_events;
  v_event public.doorbell_events;
BEGIN
  IF NOT public.is_visitor_session_owner(p_session_id, v_uid) THEN
    RAISE EXCEPTION 'Visitor session is invalid or expired';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.doorbell_events
    WHERE session_id = p_session_id AND idempotency_key = p_idempotency_key;
    IF v_existing.id IS NOT NULL THEN
      RETURN v_existing;
    END IF;
  END IF;

  SELECT * INTO v_session FROM public.visitor_sessions WHERE id = p_session_id;
  SELECT * INTO v_details FROM public.visitor_details WHERE session_id = p_session_id;
  SELECT * INTO v_settings FROM public.property_settings WHERE property_id = v_session.property_id;
  SELECT * INTO v_qr FROM public.qr_codes WHERE id = v_session.qr_code_id;
  SELECT id INTO v_conv_id FROM public.conversations WHERE session_id = p_session_id;

  IF NOT v_settings.enable_doorbell THEN
    RAISE EXCEPTION 'Digital doorbell is disabled for this property';
  END IF;

  IF v_session.doorbell_count >= 10 THEN
    RAISE EXCEPTION 'Doorbell ring limit reached for this session';
  END IF;

  SELECT max(created_at) INTO v_last_ring FROM public.doorbell_events WHERE session_id = p_session_id;
  IF v_last_ring IS NOT NULL AND v_last_ring > (timezone('utc', now()) - make_interval(secs => v_settings.doorbell_cooldown_seconds)) THEN
    RAISE EXCEPTION 'Please wait % seconds before ringing again', v_settings.doorbell_cooldown_seconds;
  END IF;

  INSERT INTO public.doorbell_events (
    property_id, qr_code_id, session_id, conversation_id, visitor_name, status, idempotency_key
  ) VALUES (
    v_session.property_id, v_session.qr_code_id, p_session_id, v_conv_id, v_details.full_name, 'pending', p_idempotency_key
  ) RETURNING * INTO v_event;

  UPDATE public.visitor_sessions
  SET doorbell_count = doorbell_count + 1, last_activity_at = timezone('utc', now())
  WHERE id = p_session_id;

  INSERT INTO public.usage_counters (property_id, period_date, doorbell_events_count)
  VALUES (v_session.property_id, timezone('utc', now())::date, 1)
  ON CONFLICT (property_id, period_date)
  DO UPDATE SET doorbell_events_count = usage_counters.doorbell_events_count + 1, updated_at = timezone('utc', now());

  INSERT INTO public.notifications (user_id, property_id, notification_type, title, body, deep_link, tag, related_entity_id)
  SELECT pm.user_id, v_session.property_id, 'doorbell_ringing',
    'Doorbell Ringing – ' || v_qr.label,
    v_details.full_name || ' is at the door',
    '/dashboard/messages/' || v_conv_id::text,
    'doorbell-' || v_event.id::text,
    v_event.id
  FROM public.property_members pm
  JOIN public.member_permissions mp ON mp.member_id = pm.id
  WHERE pm.property_id = v_session.property_id AND pm.is_suspended = false AND mp.receive_notifications = true;

  RETURN v_event;
END;
$$;

-- Create WebRTC call request
CREATE OR REPLACE FUNCTION public.create_call_request(
  p_session_id uuid,
  p_call_type public.call_type
)
RETURNS public.calls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session public.visitor_sessions;
  v_details public.visitor_details;
  v_settings public.property_settings;
  v_conv_id uuid;
  v_qr public.qr_codes;
  v_call public.calls;
BEGIN
  IF NOT public.is_visitor_session_owner(p_session_id, v_uid) THEN
    RAISE EXCEPTION 'Visitor session is invalid or expired';
  END IF;

  SELECT * INTO v_session FROM public.visitor_sessions WHERE id = p_session_id;
  SELECT * INTO v_details FROM public.visitor_details WHERE session_id = p_session_id;
  SELECT * INTO v_settings FROM public.property_settings WHERE property_id = v_session.property_id;
  SELECT * INTO v_qr FROM public.qr_codes WHERE id = v_session.qr_code_id;
  SELECT id INTO v_conv_id FROM public.conversations WHERE session_id = p_session_id;

  IF p_call_type = 'audio' AND NOT v_settings.enable_audio_calls THEN
    RAISE EXCEPTION 'Audio calls are disabled for this property';
  END IF;
  IF p_call_type = 'video' AND NOT v_settings.enable_video_calls THEN
    RAISE EXCEPTION 'Video calls are disabled for this property';
  END IF;
  IF v_settings.availability_mode <> 'available' OR v_settings.call_routing_mode = 'messages_only' THEN
    RAISE EXCEPTION 'Live calls are currently unavailable; please leave a message';
  END IF;

  -- Prevent duplicate active calls in the same session
  IF EXISTS (
    SELECT 1 FROM public.calls
    WHERE session_id = p_session_id AND status IN ('requesting', 'ringing', 'accepted', 'connecting', 'connected')
  ) THEN
    RAISE EXCEPTION 'An active call already exists for this session';
  END IF;

  INSERT INTO public.calls (
    property_id, qr_code_id, session_id, conversation_id, initiator_user_id,
    call_type, status, ring_timeout_seconds, max_duration_seconds, expires_at
  ) VALUES (
    v_session.property_id, v_session.qr_code_id, p_session_id, v_conv_id, v_uid,
    p_call_type, 'ringing', v_settings.ring_timeout_seconds, v_settings.max_call_duration_seconds,
    timezone('utc', now()) + make_interval(secs => v_settings.ring_timeout_seconds + 15)
  ) RETURNING * INTO v_call;

  INSERT INTO public.call_participants (call_id, user_id, role, state, joined_at)
  VALUES (v_call.id, v_uid, 'visitor', 'accepted', timezone('utc', now()));

  -- Add eligible members according to routing & permissions
  INSERT INTO public.call_participants (call_id, user_id, role, state)
  SELECT v_call.id, pm.user_id, 'member', 'ringing'
  FROM public.property_members pm
  JOIN public.member_permissions mp ON mp.member_id = pm.id
  WHERE pm.property_id = v_session.property_id
    AND pm.is_suspended = false
    AND pm.is_available = true
    AND (
      (p_call_type = 'audio' AND mp.answer_audio_calls = true)
      OR (p_call_type = 'video' AND mp.answer_video_calls = true)
    )
    AND (
      v_settings.call_routing_mode <> 'selected_only'
      OR pm.id = ANY(v_settings.selected_member_ids)
    );

  INSERT INTO public.call_events (call_id, actor_user_id, event_type, details)
  VALUES (v_call.id, v_uid, 'call_requested', jsonb_build_object('call_type', p_call_type));

  UPDATE public.visitor_sessions
  SET call_count = call_count + 1, last_activity_at = timezone('utc', now())
  WHERE id = p_session_id;

  INSERT INTO public.usage_counters (property_id, period_date, calls_count)
  VALUES (v_session.property_id, timezone('utc', now())::date, 1)
  ON CONFLICT (property_id, period_date)
  DO UPDATE SET calls_count = usage_counters.calls_count + 1, updated_at = timezone('utc', now());

  INSERT INTO public.notifications (user_id, property_id, notification_type, title, body, deep_link, tag, related_entity_id)
  SELECT cp.user_id, v_session.property_id,
    CASE WHEN p_call_type = 'video' THEN 'incoming_video_call'::public.notification_type ELSE 'incoming_audio_call'::public.notification_type END,
    'Incoming ' || p_call_type::text || ' call – ' || v_qr.label,
    v_details.full_name || ' is calling',
    '/dashboard/calls?callId=' || v_call.id::text,
    'call-' || v_call.id::text,
    v_call.id
  FROM public.call_participants cp
  WHERE cp.call_id = v_call.id AND cp.role = 'member';

  RETURN v_call;
END;
$$;

-- Atomic Call Acceptance: guarantees ONLY ONE member can accept a call
CREATE OR REPLACE FUNCTION public.accept_call_atomically(p_call_id uuid)
RETURNS public.calls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_call public.calls;
  v_perm text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_call FROM public.calls WHERE id = p_call_id FOR UPDATE;
  IF v_call.id IS NULL THEN
    RAISE EXCEPTION 'Call not found';
  END IF;

  v_perm := CASE WHEN v_call.call_type = 'video' THEN 'answer_video_calls' ELSE 'answer_audio_calls' END;
  IF NOT public.has_property_permission(v_call.property_id, v_perm, v_uid) THEN
    RAISE EXCEPTION 'Not authorized to answer this call';
  END IF;

  IF v_call.status NOT IN ('requesting', 'ringing') THEN
    RAISE EXCEPTION 'Call has already been % by another member or ended', v_call.status;
  END IF;

  UPDATE public.calls
  SET status = 'accepted',
      answered_by_user_id = v_uid,
      accepted_at = timezone('utc', now()),
      expires_at = timezone('utc', now()) + make_interval(secs => max_duration_seconds + 60)
  WHERE id = p_call_id
    AND status IN ('requesting', 'ringing')
  RETURNING * INTO v_call;

  UPDATE public.call_participants
  SET state = CASE WHEN user_id = v_uid THEN 'accepted' ELSE 'missed' END,
      joined_at = CASE WHEN user_id = v_uid THEN timezone('utc', now()) ELSE joined_at END
  WHERE call_id = p_call_id AND role = 'member';

  INSERT INTO public.call_events (call_id, actor_user_id, event_type)
  VALUES (p_call_id, v_uid, 'call_accepted');

  RETURN v_call;
END;
$$;

-- Reject, Cancel, or End Call
CREATE OR REPLACE FUNCTION public.update_call_state(
  p_call_id uuid,
  p_new_status public.call_status,
  p_reason text DEFAULT NULL
)
RETURNS public.calls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_call public.calls;
  v_duration integer := 0;
BEGIN
  SELECT * INTO v_call FROM public.calls WHERE id = p_call_id FOR UPDATE;
  IF v_call.id IS NULL THEN
    RAISE EXCEPTION 'Call not found';
  END IF;

  IF NOT (
    public.is_property_member(v_call.property_id, v_uid)
    OR public.is_visitor_session_owner(v_call.session_id, v_uid)
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_new_status IN ('ended', 'rejected', 'cancelled', 'missed', 'failed', 'expired') THEN
    IF v_call.connected_at IS NOT NULL THEN
      v_duration := GREATEST(0, floor(extract(epoch FROM (timezone('utc', now()) - v_call.connected_at)))::integer);
    END IF;
    UPDATE public.calls
    SET status = p_new_status,
        end_reason = p_reason,
        ended_at = timezone('utc', now()),
        duration_seconds = v_duration
    WHERE id = p_call_id
    RETURNING * INTO v_call;

    -- Purge short-lived signaling immediately on termination
    DELETE FROM public.call_signaling WHERE call_id = p_call_id;
  ELSIF p_new_status = 'connected' THEN
    UPDATE public.calls
    SET status = 'connected',
        connected_at = COALESCE(connected_at, timezone('utc', now()))
    WHERE id = p_call_id
    RETURNING * INTO v_call;
  ELSE
    UPDATE public.calls
    SET status = p_new_status
    WHERE id = p_call_id
    RETURNING * INTO v_call;
  END IF;

  INSERT INTO public.call_events (call_id, actor_user_id, event_type, details)
  VALUES (p_call_id, v_uid, 'state_' || p_new_status::text, jsonb_build_object('reason', p_reason));

  RETURN v_call;
END;
$$;

-- Member Invitations (Create, Validate, Accept, Revoke)
CREATE OR REPLACE FUNCTION public.create_member_invitation(
  p_property_id uuid,
  p_invitee_name text,
  p_invitee_email text DEFAULT NULL,
  p_relationship public.member_relationship DEFAULT 'relative',
  p_custom_relationship text DEFAULT NULL,
  p_permissions jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_raw_token text;
  v_token_hash text;
  v_inv_id uuid;
  v_max_members integer := 15;
  v_member_count integer;
BEGIN
  IF NOT public.has_property_permission(p_property_id, 'invite_members', v_uid) THEN
    RAISE EXCEPTION 'Not authorized to invite members';
  END IF;

  SELECT COALESCE((value->>'max_members_per_property')::integer, 15)
  INTO v_max_members FROM public.system_settings WHERE key = 'limits';

  SELECT count(*) INTO v_member_count FROM public.property_members WHERE property_id = p_property_id;
  IF v_member_count >= v_max_members THEN
    RAISE EXCEPTION 'Maximum member limit (%) reached for this property', v_max_members;
  END IF;

  v_raw_token := public.generate_random_public_id(28);
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  INSERT INTO public.member_invitations (
    property_id, invited_by, invitee_name, invitee_email, relationship,
    custom_relationship, token_hash, assigned_permissions
  ) VALUES (
    p_property_id, v_uid, trim(p_invitee_name), p_invitee_email, p_relationship,
    p_custom_relationship, v_token_hash, COALESCE(p_permissions, '{}'::jsonb)
  ) RETURNING id INTO v_inv_id;

  RETURN jsonb_build_object('invitation_id', v_inv_id, 'token', v_raw_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_member_invitation(p_raw_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token_hash text := encode(extensions.digest(p_raw_token, 'sha256'), 'hex');
  v_inv public.member_invitations;
  v_prop_name text;
BEGIN
  SELECT * INTO v_inv FROM public.member_invitations WHERE token_hash = v_token_hash;
  IF v_inv.id IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_found');
  END IF;

  IF v_inv.status <> 'pending' THEN
    RETURN jsonb_build_object('valid', false, 'reason', v_inv.status::text);
  END IF;

  IF v_inv.expires_at <= timezone('utc', now()) THEN
    UPDATE public.member_invitations SET status = 'expired' WHERE id = v_inv.id;
    RETURN jsonb_build_object('valid', false, 'reason', 'expired');
  END IF;

  SELECT name INTO v_prop_name FROM public.properties WHERE id = v_inv.property_id;

  RETURN jsonb_build_object(
    'valid', true,
    'invitation_id', v_inv.id,
    'property_id', v_inv.property_id,
    'property_name', v_prop_name,
    'invitee_name', v_inv.invitee_name,
    'relationship', v_inv.relationship,
    'expires_at', v_inv.expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_member_invitation(p_raw_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_anon boolean;
  v_token_hash text := encode(extensions.digest(p_raw_token, 'sha256'), 'hex');
  v_inv public.member_invitations;
  v_profile public.profiles;
  v_member_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in or register first to accept this invitation';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  v_is_anon := COALESCE(v_profile.is_anonymous, true);
  IF v_is_anon THEN
    RAISE EXCEPTION 'Anonymous visitor sessions cannot accept family member invitations';
  END IF;

  SELECT * INTO v_inv FROM public.member_invitations WHERE token_hash = v_token_hash FOR UPDATE;
  IF v_inv.id IS NULL OR v_inv.status <> 'pending' OR v_inv.expires_at <= timezone('utc', now()) THEN
    RAISE EXCEPTION 'Invitation is invalid or expired';
  END IF;

  INSERT INTO public.property_members (
    property_id, user_id, relationship, custom_relationship, display_name, is_owner
  ) VALUES (
    v_inv.property_id, v_uid, v_inv.relationship, v_inv.custom_relationship,
    COALESCE(NULLIF(v_profile.full_name, ''), v_inv.invitee_name), false
  )
  ON CONFLICT (property_id, user_id) DO UPDATE SET is_suspended = false
  RETURNING id INTO v_member_id;

  INSERT INTO public.member_permissions (
    member_id, property_id,
    receive_notifications, answer_audio_calls, answer_video_calls, send_text_replies,
    view_visitor_history, view_recorded_media, manage_deliveries, manage_qr_codes,
    manage_property_settings, invite_members, export_reports
  ) VALUES (
    v_member_id, v_inv.property_id,
    COALESCE((v_inv.assigned_permissions->>'receive_notifications')::boolean, true),
    COALESCE((v_inv.assigned_permissions->>'answer_audio_calls')::boolean, true),
    COALESCE((v_inv.assigned_permissions->>'answer_video_calls')::boolean, true),
    COALESCE((v_inv.assigned_permissions->>'send_text_replies')::boolean, true),
    COALESCE((v_inv.assigned_permissions->>'view_visitor_history')::boolean, true),
    COALESCE((v_inv.assigned_permissions->>'view_recorded_media')::boolean, true),
    COALESCE((v_inv.assigned_permissions->>'manage_deliveries')::boolean, true),
    COALESCE((v_inv.assigned_permissions->>'manage_qr_codes')::boolean, false),
    COALESCE((v_inv.assigned_permissions->>'manage_property_settings')::boolean, false),
    COALESCE((v_inv.assigned_permissions->>'invite_members')::boolean, false),
    COALESCE((v_inv.assigned_permissions->>'export_reports')::boolean, false)
  )
  ON CONFLICT (member_id) DO NOTHING;

  UPDATE public.member_invitations
  SET status = 'accepted', accepted_by = v_uid, accepted_at = timezone('utc', now())
  WHERE id = v_inv.id;

  RETURN jsonb_build_object('property_id', v_inv.property_id, 'member_id', v_member_id);
END;
$$;

-- Media Upload Authorization & Finalization (Quota & Size Enforcement)
CREATE OR REPLACE FUNCTION public.authorize_media_upload(
  p_session_id uuid,
  p_media_kind text,
  p_mime_type text,
  p_size_bytes bigint,
  p_duration_seconds integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session public.visitor_sessions;
  v_conv_id uuid;
  v_bucket text;
  v_path text;
  v_max_bytes bigint;
  v_prop_budget bigint := 52428800; -- 50 MB default per property
  v_used_bytes bigint := 0;
  v_att_id uuid;
  v_ext text;
BEGIN
  IF NOT public.is_visitor_session_owner(p_session_id, v_uid) THEN
    RAISE EXCEPTION 'Visitor session is invalid or expired';
  END IF;

  SELECT * INTO v_session FROM public.visitor_sessions WHERE id = p_session_id;
  SELECT id INTO v_conv_id FROM public.conversations WHERE session_id = p_session_id;

  IF p_media_kind = 'voice' THEN
    v_bucket := 'voice-messages';
    v_max_bytes := 1048576; -- 1 MB
    v_ext := CASE WHEN p_mime_type LIKE '%mp4%' THEN 'm4a' WHEN p_mime_type LIKE '%ogg%' THEN 'ogg' ELSE 'webm' END;
  ELSIF p_media_kind = 'video' THEN
    v_bucket := 'video-messages';
    v_max_bytes := 5242880; -- 5 MB
    v_ext := CASE WHEN p_mime_type LIKE '%mp4%' THEN 'mp4' ELSE 'webm' END;
  ELSIF p_media_kind = 'photo' THEN
    v_bucket := 'visitor-photos';
    v_max_bytes := 1048576; -- 1 MB hard ceiling, 500 KB compressed target
    v_ext := CASE WHEN p_mime_type LIKE '%png%' THEN 'png' WHEN p_mime_type LIKE '%webp%' THEN 'webp' ELSE 'jpg' END;
  ELSE
    RAISE EXCEPTION 'Unsupported media kind';
  END IF;

  IF p_size_bytes <= 0 OR p_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'File exceeds maximum allowed size for %', p_media_kind;
  END IF;

  SELECT COALESCE((value->>'max_storage_per_property_bytes')::bigint, 52428800)
  INTO v_prop_budget FROM public.system_settings WHERE key = 'limits';

  SELECT COALESCE(estimated_bytes, 0) INTO v_used_bytes
  FROM public.storage_usage WHERE property_id = v_session.property_id;

  IF (v_used_bytes + p_size_bytes) > v_prop_budget THEN
    RAISE EXCEPTION 'Property storage limit reached; please send a text message instead';
  END IF;

  v_path := v_session.property_id::text || '/' || v_session.id::text || '/' || gen_random_uuid()::text || '.' || v_ext;

  INSERT INTO public.media_attachments (
    property_id, session_id, conversation_id, uploader_user_id,
    media_kind, bucket_name, storage_path, mime_type, size_bytes, duration_seconds, upload_status
  ) VALUES (
    v_session.property_id, v_session.id, v_conv_id, v_uid,
    p_media_kind, v_bucket, v_path, p_mime_type, p_size_bytes, p_duration_seconds, 'authorized'
  ) RETURNING id INTO v_att_id;

  RETURN jsonb_build_object(
    'attachment_id', v_att_id,
    'bucket', v_bucket,
    'storage_path', v_path
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_media_attachment(
  p_attachment_id uuid,
  p_caption text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_att public.media_attachments;
  v_details public.visitor_details;
  v_msg_type public.message_type;
  v_msg_id uuid;
BEGIN
  SELECT * INTO v_att FROM public.media_attachments WHERE id = p_attachment_id FOR UPDATE;
  IF v_att.id IS NULL OR v_att.uploader_user_id <> v_uid THEN
    RAISE EXCEPTION 'Attachment not found or unauthorized';
  END IF;

  SELECT * INTO v_details FROM public.visitor_details WHERE session_id = v_att.session_id;

  v_msg_type := CASE v_att.media_kind
    WHEN 'voice' THEN 'voice'::public.message_type
    WHEN 'video' THEN 'video'::public.message_type
    ELSE 'photo'::public.message_type
  END;

  INSERT INTO public.messages (
    conversation_id, property_id, sender_user_id, sender_role, sender_display_name,
    message_type, body
  ) VALUES (
    v_att.conversation_id, v_att.property_id, v_uid, 'visitor', COALESCE(v_details.full_name, 'Visitor'),
    v_msg_type, NULLIF(trim(p_caption), '')
  ) RETURNING id INTO v_msg_id;

  UPDATE public.media_attachments
  SET upload_status = 'uploaded',
      caption = NULLIF(trim(p_caption), ''),
      message_id = v_msg_id
  WHERE id = p_attachment_id;

  INSERT INTO public.storage_usage (
    property_id, estimated_bytes, voice_bytes, video_bytes, photo_bytes, file_count
  ) VALUES (
    v_att.property_id,
    v_att.size_bytes,
    CASE WHEN v_att.media_kind = 'voice' THEN v_att.size_bytes ELSE 0 END,
    CASE WHEN v_att.media_kind = 'video' THEN v_att.size_bytes ELSE 0 END,
    CASE WHEN v_att.media_kind = 'photo' THEN v_att.size_bytes ELSE 0 END,
    1
  )
  ON CONFLICT (property_id) DO UPDATE SET
    estimated_bytes = storage_usage.estimated_bytes + v_att.size_bytes,
    voice_bytes = storage_usage.voice_bytes + CASE WHEN v_att.media_kind = 'voice' THEN v_att.size_bytes ELSE 0 END,
    video_bytes = storage_usage.video_bytes + CASE WHEN v_att.media_kind = 'video' THEN v_att.size_bytes ELSE 0 END,
    photo_bytes = storage_usage.photo_bytes + CASE WHEN v_att.media_kind = 'photo' THEN v_att.size_bytes ELSE 0 END,
    file_count = storage_usage.file_count + 1,
    updated_at = timezone('utc', now());

  UPDATE public.visitor_sessions
  SET attachment_count = attachment_count + 1, last_activity_at = timezone('utc', now())
  WHERE id = v_att.session_id;

  UPDATE public.conversations
  SET last_message_at = timezone('utc', now()),
      last_message_preview = '[' || v_att.media_kind || ']',
      unread_owner_count = unread_owner_count + 1
  WHERE id = v_att.conversation_id;

  INSERT INTO public.notifications (user_id, property_id, notification_type, title, body, deep_link, related_entity_id)
  SELECT pm.user_id, v_att.property_id,
    CASE v_att.media_kind
      WHEN 'voice' THEN 'new_voice_message'::public.notification_type
      WHEN 'video' THEN 'new_video_message'::public.notification_type
      ELSE 'new_photo'::public.notification_type
    END,
    'New ' || v_att.media_kind || ' message',
    COALESCE(v_details.full_name, 'Visitor') || ' sent a ' || v_att.media_kind,
    '/dashboard/messages/' || v_att.conversation_id::text,
    v_msg_id
  FROM public.property_members pm
  JOIN public.member_permissions mp ON mp.member_id = pm.id
  WHERE pm.property_id = v_att.property_id AND pm.is_suspended = false AND mp.receive_notifications = true;

  RETURN jsonb_build_object('message_id', v_msg_id, 'attachment_id', v_att.id);
END;
$$;

-- Delivery Request & Status Update
CREATE OR REPLACE FUNCTION public.create_delivery_request(
  p_session_id uuid,
  p_delivery_type public.delivery_type,
  p_delivery_company text DEFAULT NULL,
  p_tracking_reference text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_photo_attachment_id uuid DEFAULT NULL
)
RETURNS public.delivery_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session public.visitor_sessions;
  v_details public.visitor_details;
  v_conv_id uuid;
  v_req public.delivery_requests;
BEGIN
  IF NOT public.is_visitor_session_owner(p_session_id, v_uid) THEN
    RAISE EXCEPTION 'Visitor session is invalid or expired';
  END IF;

  SELECT * INTO v_session FROM public.visitor_sessions WHERE id = p_session_id;
  SELECT * INTO v_details FROM public.visitor_details WHERE session_id = p_session_id;
  SELECT id INTO v_conv_id FROM public.conversations WHERE session_id = p_session_id;

  INSERT INTO public.delivery_requests (
    property_id, qr_code_id, session_id, conversation_id, delivery_type,
    visitor_name, mobile_number, delivery_company, tracking_reference, description, photo_attachment_id
  ) VALUES (
    v_session.property_id, v_session.qr_code_id, p_session_id, v_conv_id, p_delivery_type,
    v_details.full_name, v_details.mobile_number, p_delivery_company, p_tracking_reference, p_description, p_photo_attachment_id
  ) RETURNING * INTO v_req;

  INSERT INTO public.delivery_events (delivery_request_id, actor_user_id, actor_role, status, note)
  VALUES (v_req.id, v_uid, 'visitor', 'requested', p_description);

  INSERT INTO public.notifications (user_id, property_id, notification_type, title, body, deep_link, related_entity_id)
  SELECT pm.user_id, v_session.property_id, 'delivery_notification',
    'Delivery Request (' || p_delivery_type::text || ')',
    v_details.full_name || COALESCE(' from ' || p_delivery_company, ''),
    '/dashboard/deliveries',
    v_req.id
  FROM public.property_members pm
  JOIN public.member_permissions mp ON mp.member_id = pm.id
  WHERE pm.property_id = v_session.property_id AND pm.is_suspended = false AND mp.receive_notifications = true;

  RETURN v_req;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_delivery_status(
  p_delivery_id uuid,
  p_status public.delivery_status,
  p_instruction text DEFAULT NULL
)
RETURNS public.delivery_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.delivery_requests;
  v_role text;
BEGIN
  SELECT * INTO v_req FROM public.delivery_requests WHERE id = p_delivery_id FOR UPDATE;
  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Delivery request not found';
  END IF;

  IF public.has_property_permission(v_req.property_id, 'manage_deliveries', v_uid) THEN
    v_role := 'member';
  ELSIF public.is_visitor_session_owner(v_req.session_id, v_uid) AND p_status IN ('delivered_by_visitor', 'cancelled') THEN
    v_role := 'visitor';
  ELSE
    RAISE EXCEPTION 'Not authorized to update this delivery';
  END IF;

  UPDATE public.delivery_requests
  SET status = p_status,
      homeowner_instruction = COALESCE(NULLIF(trim(p_instruction), ''), homeowner_instruction),
      handled_by = CASE WHEN v_role = 'member' THEN v_uid ELSE handled_by END
  WHERE id = p_delivery_id
  RETURNING * INTO v_req;

  INSERT INTO public.delivery_events (delivery_request_id, actor_user_id, actor_role, status, note)
  VALUES (p_delivery_id, v_uid, v_role, p_status, p_instruction);

  RETURN v_req;
END;
$$;

-- Message post-insert trigger to maintain conversation metadata & notifications
CREATE OR REPLACE FUNCTION public.on_message_inserted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.conversations
  SET last_message_at = NEW.created_at,
      last_message_preview = left(COALESCE(NEW.body, '[' || NEW.message_type::text || ']'), 120),
      unread_owner_count = CASE WHEN NEW.sender_role = 'visitor' THEN unread_owner_count + 1 ELSE unread_owner_count END,
      unread_visitor_count = CASE WHEN NEW.sender_role = 'member' THEN unread_visitor_count + 1 ELSE unread_visitor_count END
  WHERE id = NEW.conversation_id;

  INSERT INTO public.usage_counters (property_id, period_date, messages_count)
  VALUES (NEW.property_id, timezone('utc', now())::date, 1)
  ON CONFLICT (property_id, period_date)
  DO UPDATE SET messages_count = usage_counters.messages_count + 1, updated_at = timezone('utc', now());

  IF NEW.sender_role = 'visitor' AND NEW.message_type = 'text' THEN
    INSERT INTO public.notifications (user_id, property_id, notification_type, title, body, deep_link, related_entity_id)
    SELECT pm.user_id, NEW.property_id, 'new_text_message',
      'Message from ' || NEW.sender_display_name,
      left(COALESCE(NEW.body, 'New message'), 100),
      '/dashboard/messages/' || NEW.conversation_id::text,
      NEW.id
    FROM public.property_members pm
    JOIN public.member_permissions mp ON mp.member_id = pm.id
    WHERE pm.property_id = NEW.property_id AND pm.is_suspended = false AND mp.receive_notifications = true;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_on_message_inserted ON public.messages;
CREATE TRIGGER trg_on_message_inserted
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.on_message_inserted();

-- Mark conversation messages read
CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.conversations;
BEGIN
  IF NOT public.can_access_conversation(p_conversation_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id;
  IF public.is_visitor_session_owner(v_conv.session_id, v_uid) THEN
    UPDATE public.conversations SET unread_visitor_count = 0 WHERE id = p_conversation_id;
  ELSE
    UPDATE public.conversations SET unread_owner_count = 0 WHERE id = p_conversation_id;
  END IF;
END;
$$;

-- Cleanup expired data (idempotent, batched, safe)
CREATE OR REPLACE FUNCTION public.cleanup_expired_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expired_sessions integer := 0;
  v_deleted_signals integer := 0;
  v_deleted_notifications integer := 0;
  v_deleted_rate_limits integer := 0;
  v_expired_invites integer := 0;
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Only platform administrators or scheduled system jobs can run global cleanup';
  END IF;

  UPDATE public.visitor_sessions
  SET status = 'expired'
  WHERE status = 'active' AND expires_at <= timezone('utc', now());
  GET DIAGNOSTICS v_expired_sessions = ROW_COUNT;

  DELETE FROM public.call_signaling WHERE expires_at <= timezone('utc', now());
  GET DIAGNOSTICS v_deleted_signals = ROW_COUNT;

  DELETE FROM public.notifications WHERE expires_at <= timezone('utc', now());
  GET DIAGNOSTICS v_deleted_notifications = ROW_COUNT;

  DELETE FROM public.rate_limit_records WHERE expires_at <= timezone('utc', now());
  GET DIAGNOSTICS v_deleted_rate_limits = ROW_COUNT;

  UPDATE public.member_invitations
  SET status = 'expired'
  WHERE status = 'pending' AND expires_at <= timezone('utc', now());
  GET DIAGNOSTICS v_expired_invites = ROW_COUNT;

  UPDATE public.retention_policies
  SET last_run_at = timezone('utc', now()),
      last_deleted_count = v_deleted_signals + v_deleted_notifications + v_deleted_rate_limits;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, metadata)
  VALUES (v_uid, COALESCE(CASE WHEN v_uid IS NULL THEN 'system' ELSE 'admin' END, 'system'), 'cleanup_executed', jsonb_build_object(
    'expired_sessions', v_expired_sessions,
    'deleted_signals', v_deleted_signals,
    'deleted_notifications', v_deleted_notifications,
    'deleted_rate_limits', v_deleted_rate_limits,
    'expired_invites', v_expired_invites
  ));

  RETURN jsonb_build_object(
    'expired_sessions', v_expired_sessions,
    'deleted_signals', v_deleted_signals,
    'deleted_notifications', v_deleted_notifications,
    'deleted_rate_limits', v_deleted_rate_limits,
    'expired_invites', v_expired_invites
  );
END;
$$;

-- Admin overview statistics (privacy-preserving: aggregates only, never reads private chat content)
CREATE OR REPLACE FUNCTION public.admin_get_platform_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_platform_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Platform administrator access required';
  END IF;

  RETURN jsonb_build_object(
    'total_users', (SELECT count(*) FROM public.profiles WHERE is_anonymous = false),
    'suspended_users', (SELECT count(*) FROM public.profiles WHERE is_suspended = true),
    'total_properties', (SELECT count(*) FROM public.properties WHERE is_archived = false),
    'active_qr_codes', (SELECT count(*) FROM public.qr_codes WHERE is_active = true),
    'total_visitor_sessions', (SELECT count(*) FROM public.visitor_sessions),
    'total_doorbell_events', (SELECT count(*) FROM public.doorbell_events),
    'total_messages', (SELECT count(*) FROM public.messages),
    'audio_calls', (SELECT count(*) FROM public.calls WHERE call_type = 'audio'),
    'video_calls', (SELECT count(*) FROM public.calls WHERE call_type = 'video'),
    'missed_calls', (SELECT count(*) FROM public.calls WHERE status = 'missed'),
    'failed_calls', (SELECT count(*) FROM public.calls WHERE status = 'failed'),
    'estimated_storage_bytes', (SELECT COALESCE(sum(estimated_bytes), 0) FROM public.storage_usage),
    'open_abuse_reports', (SELECT count(*) FROM public.abuse_reports WHERE status IN ('open', 'under_review'))
  );
END;
$$;
