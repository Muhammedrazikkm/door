-- NestDoor Migration 202612210001: 100 MB per-user storage quota, storage recalculation, and 7-day media cleanup

-- 1. Update platform limits to 100 MB (104857600 bytes) per user
UPDATE public.system_settings
SET value = jsonb_set(
      jsonb_set(value, '{max_storage_per_user_bytes}', '104857600'::jsonb, true),
      '{max_storage_per_property_bytes}',
      '104857600'::jsonb,
      true
    ),
    updated_at = timezone('utc', now())
WHERE key = 'limits';

-- 2. Helper to recalculate accurate storage usage for a property from active uploaded media
CREATE OR REPLACE FUNCTION public.recalculate_property_storage_usage(p_property_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total bigint := 0;
  v_voice bigint := 0;
  v_video bigint := 0;
  v_photo bigint := 0;
  v_count integer := 0;
BEGIN
  SELECT
    COALESCE(sum(size_bytes), 0),
    COALESCE(sum(CASE WHEN media_kind = 'voice' THEN size_bytes ELSE 0 END), 0),
    COALESCE(sum(CASE WHEN media_kind = 'video' THEN size_bytes ELSE 0 END), 0),
    COALESCE(sum(CASE WHEN media_kind = 'photo' THEN size_bytes ELSE 0 END), 0),
    count(*)::integer
  INTO v_total, v_voice, v_video, v_photo, v_count
  FROM public.media_attachments
  WHERE property_id = p_property_id
    AND upload_status = 'uploaded';

  INSERT INTO public.storage_usage (
    property_id, estimated_bytes, voice_bytes, video_bytes, photo_bytes, file_count, updated_at
  ) VALUES (
    p_property_id, v_total, v_voice, v_video, v_photo, v_count, timezone('utc', now())
  )
  ON CONFLICT (property_id) DO UPDATE SET
    estimated_bytes = EXCLUDED.estimated_bytes,
    voice_bytes = EXCLUDED.voice_bytes,
    video_bytes = EXCLUDED.video_bytes,
    photo_bytes = EXCLUDED.photo_bytes,
    file_count = EXCLUDED.file_count,
    updated_at = timezone('utc', now());
END;
$$;

-- 3. Enforce 100 MB per-user quota across all non-archived properties owned by the property owner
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
  v_owner_id uuid;
  v_conv_id uuid;
  v_bucket text;
  v_path text;
  v_max_bytes bigint;
  v_user_budget bigint := 104857600; -- 100 MB default per user
  v_used_bytes bigint := 0;
  v_att_id uuid;
  v_ext text;
BEGIN
  IF NOT public.is_visitor_session_owner(p_session_id, v_uid) THEN
    RAISE EXCEPTION 'Visitor session is invalid or expired';
  END IF;

  SELECT * INTO v_session FROM public.visitor_sessions WHERE id = p_session_id;
  SELECT owner_id INTO v_owner_id FROM public.properties WHERE id = v_session.property_id;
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

  SELECT COALESCE(
    (value->>'max_storage_per_user_bytes')::bigint,
    (value->>'max_storage_per_property_bytes')::bigint,
    104857600
  )
  INTO v_user_budget FROM public.system_settings WHERE key = 'limits';

  SELECT COALESCE(sum(su.estimated_bytes), 0) INTO v_used_bytes
  FROM public.storage_usage su
  JOIN public.properties p ON p.id = su.property_id
  WHERE p.owner_id = v_owner_id
    AND p.is_archived = false;

  IF (v_used_bytes + p_size_bytes) > v_user_budget THEN
    RAISE EXCEPTION 'Account storage limit (100 MB) reached; the property owner can delete old media to free space or you can send a text message instead';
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

-- 4. Update cleanup_expired_data() to recalculate storage usage (freeing 7-day expired media quota)
--    and enforce 90-day retention for closed/expired visitor sessions while keeping media retention at 7 days
CREATE OR REPLACE FUNCTION public.cleanup_expired_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expired_sessions integer := 0;
  v_purged_old_sessions integer := 0;
  v_deleted_signals integer := 0;
  v_deleted_notifications integer := 0;
  v_deleted_rate_limits integer := 0;
  v_expired_invites integer := 0;
  v_session_retention_days integer := 90;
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

  -- Purge old closed/expired visitor sessions & text chats past retention (default 90 days)
  SELECT COALESCE(retention_days, 90)
  INTO v_session_retention_days
  FROM public.retention_policies
  WHERE policy_key = 'visitor_sessions' AND is_enabled = true;

  IF v_session_retention_days IS NOT NULL THEN
    DELETE FROM public.visitor_sessions
    WHERE status IN ('closed', 'expired')
      AND created_at <= timezone('utc', now()) - make_interval(days => v_session_retention_days);
    GET DIAGNOSTICS v_purged_old_sessions = ROW_COUNT;
  END IF;

  -- Recalculate storage_usage across all properties so deleted/expired 7-day media frees the 100 MB quota
  WITH active_media AS (
    SELECT
      property_id,
      COALESCE(sum(size_bytes), 0)::bigint AS total_bytes,
      COALESCE(sum(CASE WHEN media_kind = 'voice' THEN size_bytes ELSE 0 END), 0)::bigint AS voice_bytes,
      COALESCE(sum(CASE WHEN media_kind = 'video' THEN size_bytes ELSE 0 END), 0)::bigint AS video_bytes,
      COALESCE(sum(CASE WHEN media_kind = 'photo' THEN size_bytes ELSE 0 END), 0)::bigint AS photo_bytes,
      count(*)::integer AS file_count
    FROM public.media_attachments
    WHERE upload_status = 'uploaded'
    GROUP BY property_id
  )
  UPDATE public.storage_usage su
  SET estimated_bytes = COALESCE(am.total_bytes, 0),
      voice_bytes = COALESCE(am.voice_bytes, 0),
      video_bytes = COALESCE(am.video_bytes, 0),
      photo_bytes = COALESCE(am.photo_bytes, 0),
      file_count = COALESCE(am.file_count, 0),
      updated_at = timezone('utc', now())
  FROM (
    SELECT su2.property_id, am2.total_bytes, am2.voice_bytes, am2.video_bytes, am2.photo_bytes, am2.file_count
    FROM public.storage_usage su2
    LEFT JOIN active_media am2 ON am2.property_id = su2.property_id
  ) am
  WHERE su.property_id = am.property_id;

  UPDATE public.retention_policies
  SET last_run_at = timezone('utc', now()),
      last_deleted_count = CASE
        WHEN policy_key = 'visitor_sessions' OR policy_key = 'text_messages' THEN v_purged_old_sessions
        WHEN policy_key = 'notifications' THEN v_deleted_notifications
        ELSE v_deleted_signals + v_deleted_notifications + v_deleted_rate_limits
      END
  WHERE policy_key <> 'visitor_media';

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, metadata)
  VALUES (v_uid, COALESCE(CASE WHEN v_uid IS NULL THEN 'system' ELSE 'admin' END, 'system'), 'cleanup_executed', jsonb_build_object(
    'expired_sessions', v_expired_sessions,
    'purged_old_sessions', v_purged_old_sessions,
    'deleted_signals', v_deleted_signals,
    'deleted_notifications', v_deleted_notifications,
    'deleted_rate_limits', v_deleted_rate_limits,
    'expired_invites', v_expired_invites
  ));

  RETURN jsonb_build_object(
    'expired_sessions', v_expired_sessions,
    'purged_old_sessions', v_purged_old_sessions,
    'deleted_signals', v_deleted_signals,
    'deleted_notifications', v_deleted_notifications,
    'deleted_rate_limits', v_deleted_rate_limits,
    'expired_invites', v_expired_invites
  );
END;
$$;
