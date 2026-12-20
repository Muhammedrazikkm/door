-- NestDoor Migration 202612200001: Keep conversations.status and visitor_sessions.status synchronized

-- Allow permitted property members (who can close conversations) to also update visitor_sessions status
DROP POLICY IF EXISTS "Visitor can close own session" ON public.visitor_sessions;
CREATE POLICY "Visitor can close own session" ON public.visitor_sessions
  FOR UPDATE TO authenticated
  USING (
    visitor_auth_uid = auth.uid()
    OR public.is_property_owner(property_id, auth.uid())
    OR public.has_property_permission(property_id, 'send_text_replies', auth.uid())
  )
  WITH CHECK (
    visitor_auth_uid = auth.uid()
    OR public.is_property_owner(property_id, auth.uid())
    OR public.has_property_permission(property_id, 'send_text_replies', auth.uid())
  );

-- Sync conversation status -> visitor_session status
CREATE OR REPLACE FUNCTION public.sync_conversation_status_to_session()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.status IN ('closed', 'archived') AND OLD.status = 'open' THEN
    UPDATE public.visitor_sessions
    SET status = 'closed',
        ended_at = COALESCE(ended_at, timezone('utc', now()))
    WHERE id = NEW.session_id
      AND status = 'active';
  ELSIF NEW.status = 'open' AND OLD.status IN ('closed', 'archived') THEN
    UPDATE public.visitor_sessions
    SET status = 'active',
        ended_at = NULL
    WHERE id = NEW.session_id
      AND status = 'closed'
      AND expires_at > timezone('utc', now());
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_conversation_status_to_session ON public.conversations;
CREATE TRIGGER trg_sync_conversation_status_to_session
  AFTER UPDATE OF status ON public.conversations
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.sync_conversation_status_to_session();

-- Sync visitor_session status -> conversation status
CREATE OR REPLACE FUNCTION public.sync_session_status_to_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.status IN ('closed', 'expired', 'blocked') AND OLD.status = 'active' THEN
    UPDATE public.conversations
    SET status = 'closed',
        closed_at = COALESCE(closed_at, timezone('utc', now()))
    WHERE session_id = NEW.id
      AND status = 'open';
  ELSIF NEW.status = 'active' AND OLD.status = 'closed' THEN
    UPDATE public.conversations
    SET status = 'open',
        closed_at = NULL
    WHERE session_id = NEW.id
      AND status = 'closed';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_session_status_to_conversation ON public.visitor_sessions;
CREATE TRIGGER trg_sync_session_status_to_conversation
  AFTER UPDATE OF status ON public.visitor_sessions
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.sync_session_status_to_conversation();

-- Backfill existing out-of-sync records
UPDATE public.visitor_sessions vs
SET status = 'closed',
    ended_at = COALESCE(vs.ended_at, c.closed_at, timezone('utc', now()))
FROM public.conversations c
WHERE c.session_id = vs.id
  AND c.status IN ('closed', 'archived')
  AND vs.status = 'active';

UPDATE public.conversations c
SET status = 'closed',
    closed_at = COALESCE(c.closed_at, vs.ended_at, timezone('utc', now()))
FROM public.visitor_sessions vs
WHERE vs.id = c.session_id
  AND vs.status IN ('closed', 'expired', 'blocked')
  AND c.status = 'open';
