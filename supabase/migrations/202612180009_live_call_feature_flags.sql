-- NestDoor Migration 0009: Platform-wide Live Audio & Video Call Feature Flags (Disabled by default; re-enable anytime)

INSERT INTO public.system_settings (key, value, description)
VALUES (
  'features',
  '{"enable_audio_calls": false, "enable_video_calls": false}'::jsonb,
  'Platform-wide live WebRTC audio/video calling feature toggles'
)
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  description = EXCLUDED.description;

-- Update resolve_public_qr to respect platform-wide features flag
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
  v_features jsonb := '{}'::jsonb;
  v_global_audio boolean := false;
  v_global_video boolean := false;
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
  SELECT COALESCE(value, '{}'::jsonb) INTO v_features FROM public.system_settings WHERE key = 'features';
  v_global_audio := COALESCE((v_features->>'enable_audio_calls')::boolean, false);
  v_global_video := COALESCE((v_features->>'enable_video_calls')::boolean, false);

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
      'audio', v_global_audio AND v_live_calls_allowed AND v_settings.enable_audio_calls AND COALESCE((v_qr.enabled_methods->>'audio')::boolean, true),
      'video', v_global_video AND v_live_calls_allowed AND v_settings.enable_video_calls AND COALESCE((v_qr.enabled_methods->>'video')::boolean, true),
      'voice', v_settings.enable_voice_messages AND COALESCE((v_qr.enabled_methods->>'voice')::boolean, true),
      'video_message', v_settings.enable_video_messages AND COALESCE((v_qr.enabled_methods->>'video_message')::boolean, true),
      'photo', v_settings.enable_photo_messages AND COALESCE((v_qr.enabled_methods->>'photo')::boolean, true),
      'delivery', v_settings.enable_delivery_mode AND COALESCE((v_qr.enabled_methods->>'delivery')::boolean, true)
    )
  );
END;
$$;

-- Update create_call_request to enforce platform-wide features flag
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
  v_features jsonb := '{}'::jsonb;
  v_conv_id uuid;
  v_qr public.qr_codes;
  v_call public.calls;
BEGIN
  IF NOT public.is_visitor_session_owner(p_session_id, v_uid) THEN
    RAISE EXCEPTION 'Visitor session is invalid or expired';
  END IF;

  SELECT COALESCE(value, '{}'::jsonb) INTO v_features FROM public.system_settings WHERE key = 'features';
  IF p_call_type = 'audio' AND NOT COALESCE((v_features->>'enable_audio_calls')::boolean, false) THEN
    RAISE EXCEPTION 'Live audio calls are currently disabled on this platform';
  END IF;
  IF p_call_type = 'video' AND NOT COALESCE((v_features->>'enable_video_calls')::boolean, false) THEN
    RAISE EXCEPTION 'Live video calls are currently disabled on this platform';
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
