-- NestDoor Migration 0010: Backfill missing profiles & ensure property creation handles existing auth users

INSERT INTO public.profiles (
  id, full_name, email, email_verified, country_code, mobile_number, is_anonymous
)
SELECT
  u.id,
  COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), CASE WHEN COALESCE(u.is_anonymous, false) THEN 'Visitor' ELSE 'Homeowner' END),
  u.email,
  (u.email_confirmed_at IS NOT NULL),
  COALESCE(NULLIF(u.raw_user_meta_data->>'country_code', ''), '+91'),
  u.raw_user_meta_data->>'mobile_number',
  COALESCE(u.is_anonymous, false)
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.notification_preferences (user_id)
SELECT p.id
FROM public.profiles p
LEFT JOIN public.notification_preferences np ON np.user_id = p.id
WHERE p.is_anonymous = false AND np.id IS NULL
ON CONFLICT (user_id) DO NOTHING;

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
SET search_path = public, auth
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

  -- Ensure profile exists if user signed up before trigger was installed
  INSERT INTO public.profiles (id, full_name, email, email_verified, is_anonymous)
  SELECT
    u.id,
    COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), 'Homeowner'),
    u.email,
    (u.email_confirmed_at IS NOT NULL),
    COALESCE(u.is_anonymous, false)
  FROM auth.users u
  WHERE u.id = v_uid
  ON CONFLICT (id) DO NOTHING;

  SELECT is_anonymous, is_suspended INTO v_is_anon, v_is_suspended
  FROM public.profiles WHERE id = v_uid;

  IF COALESCE(v_is_anon, true) OR COALESCE(v_is_suspended, false) THEN
    RAISE EXCEPTION 'Account is not authorized to create properties';
  END IF;

  SELECT COALESCE((value->>'max_properties_per_account')::integer, 5)
  INTO v_max_props FROM public.system_settings WHERE key = 'limits';

  SELECT count(*) INTO v_existing_count
  FROM public.properties WHERE owner_id = v_uid AND is_archived = false;

  IF v_existing_count >= COALESCE(v_max_props, 5) THEN
    RAISE EXCEPTION 'Maximum property limit (%) reached for free tier', COALESCE(v_max_props, 5);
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
