-- NestDoor Migration 202612210003: Owner-callable RPC to clear media/visitor data & recalculate storage usage

CREATE OR REPLACE FUNCTION public.clear_owner_data(
  p_scope text DEFAULT 'media_only',
  p_property_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_scope text := CASE WHEN p_scope = 'all_visitor_data' THEN 'all_visitor_data' ELSE 'media_only' END;
  v_prop_ids uuid[];
  v_pid uuid;
  v_cleared_media integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT array_agg(id)
  INTO v_prop_ids
  FROM public.properties
  WHERE owner_id = v_uid
    AND (p_property_id IS NULL OR id = p_property_id);

  IF v_prop_ids IS NULL OR array_length(v_prop_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'No matching owned properties found';
  END IF;

  IF v_scope = 'all_visitor_data' THEN
    DELETE FROM public.media_attachments WHERE property_id = ANY(v_prop_ids);
    GET DIAGNOSTICS v_cleared_media = ROW_COUNT;
    DELETE FROM public.visitor_sessions WHERE property_id = ANY(v_prop_ids);
    DELETE FROM public.qr_scan_events WHERE property_id = ANY(v_prop_ids);
    DELETE FROM public.blocked_visitors WHERE property_id = ANY(v_prop_ids);
    DELETE FROM public.notifications WHERE property_id = ANY(v_prop_ids);
  ELSE
    UPDATE public.media_attachments
    SET upload_status = 'deleted'
    WHERE property_id = ANY(v_prop_ids)
      AND upload_status <> 'deleted';
    GET DIAGNOSTICS v_cleared_media = ROW_COUNT;
  END IF;

  FOREACH v_pid IN ARRAY v_prop_ids LOOP
    PERFORM public.recalculate_property_storage_usage(v_pid);
  END LOOP;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, metadata)
  VALUES (
    v_uid,
    'owner',
    CASE WHEN v_scope = 'all_visitor_data' THEN 'owner_cleared_visitor_data' ELSE 'owner_cleared_media' END,
    jsonb_build_object('scope', v_scope, 'property_ids', v_prop_ids, 'cleared_media_rows', v_cleared_media)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'scope', v_scope,
    'clearedProperties', array_length(v_prop_ids, 1),
    'clearedMediaRows', v_cleared_media
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.clear_owner_data(text, uuid) TO authenticated;
