-- NestDoor Migration 0006: Authorization Helpers and Row Level Security (RLS)

-- Helper functions with safe search_path
CREATE OR REPLACE FUNCTION public.is_platform_admin(p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_roles
    WHERE user_id = p_uid AND role IN ('admin', 'moderator')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_property_owner(p_property_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.properties
    WHERE id = p_property_id AND owner_id = p_uid
  );
$$;

CREATE OR REPLACE FUNCTION public.is_property_member(p_property_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.property_members pm
    WHERE pm.property_id = p_property_id
      AND pm.user_id = p_uid
      AND pm.is_suspended = false
  );
$$;

CREATE OR REPLACE FUNCTION public.has_property_permission(p_property_id uuid, p_perm text, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner boolean;
  v_allowed boolean := false;
BEGIN
  SELECT public.is_property_owner(p_property_id, p_uid) INTO v_owner;
  IF v_owner THEN
    RETURN true;
  END IF;

  SELECT CASE p_perm
    WHEN 'receive_notifications' THEN mp.receive_notifications
    WHEN 'answer_audio_calls' THEN mp.answer_audio_calls
    WHEN 'answer_video_calls' THEN mp.answer_video_calls
    WHEN 'send_text_replies' THEN mp.send_text_replies
    WHEN 'view_visitor_history' THEN mp.view_visitor_history
    WHEN 'view_recorded_media' THEN mp.view_recorded_media
    WHEN 'manage_deliveries' THEN mp.manage_deliveries
    WHEN 'manage_qr_codes' THEN mp.manage_qr_codes
    WHEN 'manage_property_settings' THEN mp.manage_property_settings
    WHEN 'invite_members' THEN mp.invite_members
    WHEN 'export_reports' THEN mp.export_reports
    ELSE false
  END
  INTO v_allowed
  FROM public.property_members pm
  JOIN public.member_permissions mp ON mp.member_id = pm.id
  WHERE pm.property_id = p_property_id
    AND pm.user_id = p_uid
    AND pm.is_suspended = false;

  RETURN COALESCE(v_allowed, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.is_visitor_session_owner(p_session_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.visitor_sessions vs
    WHERE vs.id = p_session_id
      AND vs.visitor_auth_uid = p_uid
      AND vs.status = 'active'
      AND vs.expires_at > timezone('utc', now())
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_conversation(p_conversation_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND (
        public.is_property_member(c.property_id, p_uid)
        OR public.is_visitor_session_owner(c.session_id, p_uid)
      )
  );
$$;

-- Enable RLS on ALL tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quick_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_scan_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visitor_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visitor_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doorbell_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_signaling ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abuse_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

-- 1. profiles
CREATE POLICY "Users view own profile or co-members" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_platform_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.property_members pm1
      JOIN public.property_members pm2 ON pm1.property_id = pm2.property_id
      WHERE pm1.user_id = auth.uid() AND pm2.user_id = profiles.id
    )
  );

CREATE POLICY "Users update own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND is_suspended = (SELECT p.is_suspended FROM public.profiles p WHERE p.id = auth.uid()));

-- 2. platform_roles (read own or admin; never self-insert)
CREATE POLICY "Read own platform role or admin" ON public.platform_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_platform_admin(auth.uid()));

-- 3. properties
CREATE POLICY "Members and admins view properties" ON public.properties
  FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR public.is_property_member(id, auth.uid())
    OR public.is_platform_admin(auth.uid())
  );

CREATE POLICY "Authenticated non-anon users create properties" ON public.properties
  FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND (p.is_anonymous = true OR p.is_suspended = true))
  );

CREATE POLICY "Owners or permitted members update property" ON public.properties
  FOR UPDATE TO authenticated
  USING (public.has_property_permission(id, 'manage_property_settings', auth.uid()))
  WITH CHECK (owner_id = (SELECT p.owner_id FROM public.properties p WHERE p.id = properties.id));

CREATE POLICY "Only owners delete properties" ON public.properties
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- 4. property_contacts
CREATE POLICY "Members view property contacts" ON public.property_contacts
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()));

CREATE POLICY "Property managers edit contacts" ON public.property_contacts
  FOR ALL TO authenticated
  USING (public.has_property_permission(property_id, 'manage_property_settings', auth.uid()))
  WITH CHECK (public.has_property_permission(property_id, 'manage_property_settings', auth.uid()));

-- 5. property_members
CREATE POLICY "Members view property roster" ON public.property_members
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()) OR user_id = auth.uid());

CREATE POLICY "Owners manage property members" ON public.property_members
  FOR ALL TO authenticated
  USING (public.is_property_owner(property_id, auth.uid()))
  WITH CHECK (public.is_property_owner(property_id, auth.uid()));

CREATE POLICY "Member updates own availability" ON public.property_members
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND is_owner = (SELECT pm.is_owner FROM public.property_members pm WHERE pm.id = property_members.id));

-- 6. member_permissions
CREATE POLICY "Members view permissions" ON public.member_permissions
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()));

CREATE POLICY "Owners manage member permissions" ON public.member_permissions
  FOR ALL TO authenticated
  USING (public.is_property_owner(property_id, auth.uid()))
  WITH CHECK (public.is_property_owner(property_id, auth.uid()));

-- 7. member_invitations
CREATE POLICY "Authorized members view invitations" ON public.member_invitations
  FOR SELECT TO authenticated
  USING (public.has_property_permission(property_id, 'invite_members', auth.uid()));

CREATE POLICY "Authorized members manage invitations" ON public.member_invitations
  FOR ALL TO authenticated
  USING (public.has_property_permission(property_id, 'invite_members', auth.uid()))
  WITH CHECK (public.has_property_permission(property_id, 'invite_members', auth.uid()));

-- 8. property_settings
CREATE POLICY "Members view property settings" ON public.property_settings
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()));

CREATE POLICY "Property managers update settings" ON public.property_settings
  FOR ALL TO authenticated
  USING (public.has_property_permission(property_id, 'manage_property_settings', auth.uid()))
  WITH CHECK (public.has_property_permission(property_id, 'manage_property_settings', auth.uid()));

-- 9. property_schedules
CREATE POLICY "Members view property schedules" ON public.property_schedules
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()));

CREATE POLICY "Property managers edit schedules" ON public.property_schedules
  FOR ALL TO authenticated
  USING (public.has_property_permission(property_id, 'manage_property_settings', auth.uid()))
  WITH CHECK (public.has_property_permission(property_id, 'manage_property_settings', auth.uid()));

-- 10. quick_replies
CREATE POLICY "Members and visitors read applicable quick replies" ON public.quick_replies
  FOR SELECT TO authenticated
  USING (
    is_system_default = true
    OR (property_id IS NOT NULL AND public.is_property_member(property_id, auth.uid()))
  );

CREATE POLICY "Property managers manage custom quick replies" ON public.quick_replies
  FOR ALL TO authenticated
  USING (property_id IS NOT NULL AND public.has_property_permission(property_id, 'manage_property_settings', auth.uid()))
  WITH CHECK (property_id IS NOT NULL AND public.has_property_permission(property_id, 'manage_property_settings', auth.uid()));

-- 11. consent_records
CREATE POLICY "Users manage own consent records" ON public.consent_records
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 12. qr_codes
CREATE POLICY "Members and admins view qr codes" ON public.qr_codes
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()) OR public.is_platform_admin(auth.uid()));

CREATE POLICY "QR managers edit qr codes" ON public.qr_codes
  FOR ALL TO authenticated
  USING (public.has_property_permission(property_id, 'manage_qr_codes', auth.uid()) OR public.is_platform_admin(auth.uid()))
  WITH CHECK (public.has_property_permission(property_id, 'manage_qr_codes', auth.uid()) OR public.is_platform_admin(auth.uid()));

-- 13. qr_scan_events
CREATE POLICY "Members view scan events" ON public.qr_scan_events
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()) OR public.is_platform_admin(auth.uid()));

-- 14. visitor_sessions
CREATE POLICY "Members or session owner view visitor sessions" ON public.visitor_sessions
  FOR SELECT TO authenticated
  USING (
    visitor_auth_uid = auth.uid()
    OR public.has_property_permission(property_id, 'view_visitor_history', auth.uid())
  );

CREATE POLICY "Visitor can close own session" ON public.visitor_sessions
  FOR UPDATE TO authenticated
  USING (visitor_auth_uid = auth.uid() OR public.is_property_owner(property_id, auth.uid()))
  WITH CHECK (visitor_auth_uid = auth.uid() OR public.is_property_owner(property_id, auth.uid()));

CREATE POLICY "Owners delete visitor sessions" ON public.visitor_sessions
  FOR DELETE TO authenticated
  USING (public.is_property_owner(property_id, auth.uid()));

-- 15. visitor_details
CREATE POLICY "Members or session owner view visitor details" ON public.visitor_details
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.visitor_sessions vs WHERE vs.id = session_id AND vs.visitor_auth_uid = auth.uid())
    OR public.has_property_permission(property_id, 'view_visitor_history', auth.uid())
  );

-- 16. conversations
CREATE POLICY "Conversation participants view conversation" ON public.conversations
  FOR SELECT TO authenticated
  USING (public.can_access_conversation(id, auth.uid()));

CREATE POLICY "Authorized members update conversation status" ON public.conversations
  FOR UPDATE TO authenticated
  USING (public.has_property_permission(property_id, 'send_text_replies', auth.uid()))
  WITH CHECK (public.has_property_permission(property_id, 'send_text_replies', auth.uid()));

-- 17. conversation_participants
CREATE POLICY "Participants view conversation participants" ON public.conversation_participants
  FOR SELECT TO authenticated
  USING (public.can_access_conversation(conversation_id, auth.uid()));

-- 18. messages
CREATE POLICY "Participants view messages" ON public.messages
  FOR SELECT TO authenticated
  USING (public.can_access_conversation(conversation_id, auth.uid()));

CREATE POLICY "Participants send messages via authorized rules" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_user_id = auth.uid()
    AND public.can_access_conversation(conversation_id, auth.uid())
    AND (
      (sender_role = 'visitor' AND EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = conversation_id AND public.is_visitor_session_owner(c.session_id, auth.uid())
      ))
      OR (sender_role = 'member' AND public.has_property_permission(property_id, 'send_text_replies', auth.uid()))
    )
  );

CREATE POLICY "Owners soft delete messages" ON public.messages
  FOR UPDATE TO authenticated
  USING (public.is_property_owner(property_id, auth.uid()))
  WITH CHECK (public.is_property_owner(property_id, auth.uid()));

-- 19. message_receipts
CREATE POLICY "Participants view message receipts" ON public.message_receipts
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND public.can_access_conversation(m.conversation_id, auth.uid())
    )
  );

-- 20. media_attachments
CREATE POLICY "Authorized members or uploader view media metadata" ON public.media_attachments
  FOR SELECT TO authenticated
  USING (
    uploader_user_id = auth.uid()
    OR public.has_property_permission(property_id, 'view_recorded_media', auth.uid())
  );

CREATE POLICY "Owners delete media metadata" ON public.media_attachments
  FOR DELETE TO authenticated
  USING (public.is_property_owner(property_id, auth.uid()) OR uploader_user_id = auth.uid());

-- 21. doorbell_events
CREATE POLICY "Members and session owner view doorbell events" ON public.doorbell_events
  FOR SELECT TO authenticated
  USING (
    public.is_property_member(property_id, auth.uid())
    OR public.is_visitor_session_owner(session_id, auth.uid())
  );

CREATE POLICY "Members acknowledge doorbell" ON public.doorbell_events
  FOR UPDATE TO authenticated
  USING (public.is_property_member(property_id, auth.uid()) OR public.is_visitor_session_owner(session_id, auth.uid()))
  WITH CHECK (public.is_property_member(property_id, auth.uid()) OR public.is_visitor_session_owner(session_id, auth.uid()));

-- 22. calls
CREATE POLICY "Members and session owner view calls" ON public.calls
  FOR SELECT TO authenticated
  USING (
    public.is_property_member(property_id, auth.uid())
    OR public.is_visitor_session_owner(session_id, auth.uid())
  );

-- 23. call_participants
CREATE POLICY "Call participants view call participants" ON public.call_participants
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.calls c
      WHERE c.id = call_id AND (public.is_property_member(c.property_id, auth.uid()) OR public.is_visitor_session_owner(c.session_id, auth.uid()))
    )
  );

-- 24. call_events
CREATE POLICY "Call participants view call events" ON public.call_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.calls c
      WHERE c.id = call_id AND (public.is_property_member(c.property_id, auth.uid()) OR public.is_visitor_session_owner(c.session_id, auth.uid()))
    )
  );

-- 25. call_signaling
CREATE POLICY "Call participants exchange signaling" ON public.call_signaling
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.calls c
      WHERE c.id = call_id AND (public.is_property_member(c.property_id, auth.uid()) OR public.is_visitor_session_owner(c.session_id, auth.uid()))
    )
  );

CREATE POLICY "Call participants insert signaling" ON public.call_signaling
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.calls c
      WHERE c.id = call_id
        AND c.status IN ('requesting', 'ringing', 'accepted', 'connecting', 'connected', 'reconnecting')
        AND (public.is_property_member(c.property_id, auth.uid()) OR public.is_visitor_session_owner(c.session_id, auth.uid()))
    )
  );

-- 26. delivery_requests
CREATE POLICY "Members and session owner view delivery requests" ON public.delivery_requests
  FOR SELECT TO authenticated
  USING (
    public.has_property_permission(property_id, 'manage_deliveries', auth.uid())
    OR public.is_visitor_session_owner(session_id, auth.uid())
  );

-- 27. delivery_events
CREATE POLICY "Members and session owner view delivery events" ON public.delivery_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.delivery_requests dr
      WHERE dr.id = delivery_request_id
        AND (public.has_property_permission(dr.property_id, 'manage_deliveries', auth.uid()) OR public.is_visitor_session_owner(dr.session_id, auth.uid()))
    )
  );

-- 28. notifications
CREATE POLICY "Users manage own notifications" ON public.notifications
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 29. notification_preferences
CREATE POLICY "Users manage own notification preferences" ON public.notification_preferences
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 30. push_subscriptions
CREATE POLICY "Users manage own push subscriptions" ON public.push_subscriptions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 31. blocked_visitors
CREATE POLICY "Property owners manage blocked visitors" ON public.blocked_visitors
  FOR ALL TO authenticated
  USING (public.is_property_owner(property_id, auth.uid()))
  WITH CHECK (public.is_property_owner(property_id, auth.uid()));

-- 32. abuse_reports
CREATE POLICY "Reporters and admins view abuse reports" ON public.abuse_reports
  FOR SELECT TO authenticated
  USING (reporter_user_id = auth.uid() OR public.is_platform_admin(auth.uid()));

CREATE POLICY "Authenticated users submit abuse reports" ON public.abuse_reports
  FOR INSERT TO authenticated
  WITH CHECK (reporter_user_id = auth.uid());

CREATE POLICY "Admins update abuse reports" ON public.abuse_reports
  FOR UPDATE TO authenticated
  USING (public.is_platform_admin(auth.uid()))
  WITH CHECK (public.is_platform_admin(auth.uid()));

-- 33. rate_limit_records (service/RPC only; no direct client access)
CREATE POLICY "Admins view rate limit records" ON public.rate_limit_records
  FOR SELECT TO authenticated
  USING (public.is_platform_admin(auth.uid()));

-- 34. usage_counters
CREATE POLICY "Members and admins view usage counters" ON public.usage_counters
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()) OR public.is_platform_admin(auth.uid()));

-- 35. storage_usage
CREATE POLICY "Members and admins view storage usage" ON public.storage_usage
  FOR SELECT TO authenticated
  USING (public.is_property_member(property_id, auth.uid()) OR public.is_platform_admin(auth.uid()));

-- 36. retention_policies
CREATE POLICY "Authenticated read retention policies" ON public.retention_policies
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins manage retention policies" ON public.retention_policies
  FOR ALL TO authenticated
  USING (public.is_platform_admin(auth.uid()))
  WITH CHECK (public.is_platform_admin(auth.uid()));

-- 37. system_settings
CREATE POLICY "Authenticated read system settings" ON public.system_settings
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins manage system settings" ON public.system_settings
  FOR ALL TO authenticated
  USING (public.is_platform_admin(auth.uid()))
  WITH CHECK (public.is_platform_admin(auth.uid()));

-- 38. announcements
CREATE POLICY "Users read active announcements" ON public.announcements
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_platform_admin(auth.uid()));

CREATE POLICY "Admins manage announcements" ON public.announcements
  FOR ALL TO authenticated
  USING (public.is_platform_admin(auth.uid()))
  WITH CHECK (public.is_platform_admin(auth.uid()));

-- 39. audit_logs
CREATE POLICY "Admins view audit logs" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_platform_admin(auth.uid()));

-- 40. contact_messages
CREATE POLICY "Admins view contact messages" ON public.contact_messages
  FOR SELECT TO authenticated
  USING (public.is_platform_admin(auth.uid()));
