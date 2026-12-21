-- NestDoor Migration 202612210002: Fix double unread_owner_count increment on voice/video/photo uploads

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

  -- Prevent duplicate processing if finalize_media_attachment is retried
  IF v_att.upload_status = 'uploaded' AND v_att.message_id IS NOT NULL THEN
    RETURN jsonb_build_object('message_id', v_att.message_id, 'attachment_id', v_att.id);
  END IF;

  SELECT * INTO v_details FROM public.visitor_details WHERE session_id = v_att.session_id;

  v_msg_type := CASE v_att.media_kind
    WHEN 'voice' THEN 'voice'::public.message_type
    WHEN 'video' THEN 'video'::public.message_type
    ELSE 'photo'::public.message_type
  END;

  -- Inserting into public.messages fires trg_on_message_inserted, which updates
  -- conversations.last_message_at, last_message_preview, and unread_owner_count (+1).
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

-- Also mark related unread message/visitor notifications read when opening a conversation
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
    UPDATE public.notifications
    SET is_read = true,
        read_at = timezone('utc', now())
    WHERE user_id = v_uid
      AND is_read = false
      AND deep_link = '/dashboard/messages/' || p_conversation_id::text
      AND notification_type IN ('new_visitor', 'new_text_message', 'new_voice_message', 'new_video_message', 'new_photo');
  END IF;
END;
$$;
