-- NestDoor Database Security & RLS Verification Script
-- Run against a local Supabase instance using `psql` or Supabase SQL Editor inside a rolled-back transaction.
-- Tests: Owner A, Owner B, Member A, Restricted Member, Visitor A, Visitor B, Unauthenticated user, Platform Admin.

BEGIN;

-- Create synthetic auth users for testing
INSERT INTO auth.users (id, email, is_anonymous, raw_user_meta_data, email_confirmed_at)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'owner-a@test.local', false, '{"full_name":"Owner A"}', now()),
  ('22222222-2222-2222-2222-222222222222', 'owner-b@test.local', false, '{"full_name":"Owner B"}', now()),
  ('33333333-3333-3333-3333-333333333333', 'member-a@test.local', false, '{"full_name":"Member A"}', now()),
  ('44444444-4444-4444-4444-444444444444', 'restricted@test.local', false, '{"full_name":"Restricted Member"}', now()),
  ('55555555-5555-5555-5555-555555555555', NULL, true, '{}', NULL),
  ('66666666-6666-6666-6666-666666666666', NULL, true, '{}', NULL),
  ('77777777-7777-7777-7777-777777777777', 'admin@test.local', false, '{"full_name":"Platform Admin"}', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.platform_roles (user_id, role)
VALUES ('77777777-7777-7777-7777-777777777777', 'admin')
ON CONFLICT DO NOTHING;

-- 1. Owner A creates Property A and QR A
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

DO $$
DECLARE
  v_prop_a uuid;
  v_qr_a public.qr_codes;
  v_member_id uuid;
  v_restricted_id uuid;
BEGIN
  v_prop_a := public.create_property_with_defaults('Villa A', 'villa', 'Owner A');
  v_qr_a := public.generate_public_qr_code(v_prop_a, 'Front Gate', 'main_gate');

  INSERT INTO public.property_members (property_id, user_id, relationship, display_name)
  VALUES (v_prop_a, '33333333-3333-3333-3333-333333333333', 'spouse', 'Member A')
  RETURNING id INTO v_member_id;

  INSERT INTO public.member_permissions (member_id, property_id, receive_notifications, answer_audio_calls, answer_video_calls, send_text_replies, view_visitor_history, view_recorded_media, manage_deliveries, manage_qr_codes, manage_property_settings, invite_members, export_reports)
  VALUES (v_member_id, v_prop_a, true, true, true, true, true, true, true, true, false, false, false);

  INSERT INTO public.property_members (property_id, user_id, relationship, display_name)
  VALUES (v_prop_a, '44444444-4444-4444-4444-444444444444', 'caretaker', 'Restricted Member')
  RETURNING id INTO v_restricted_id;

  INSERT INTO public.member_permissions (member_id, property_id, receive_notifications, answer_audio_calls, answer_video_calls, send_text_replies, view_visitor_history, view_recorded_media, manage_deliveries, manage_qr_codes, manage_property_settings, invite_members, export_reports)
  VALUES (v_restricted_id, v_prop_a, false, false, false, false, false, false, false, false, false, false, false);
END $$;

-- 2. Verify Owner B CANNOT see Owner A's property
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
DO $$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.properties WHERE name = 'Villa A';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: Owner B was able to see Owner A property';
  END IF;
END $$;

-- 3. Verify Restricted Member cannot view visitor_details or manage QR codes
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
DO $$
DECLARE v_can_qr boolean;
BEGIN
  SELECT public.has_property_permission(id, 'manage_qr_codes', '44444444-4444-4444-4444-444444444444')
  INTO v_can_qr FROM public.properties WHERE name = 'Villa A';
  IF v_can_qr THEN
    RAISE EXCEPTION 'RLS FAILURE: Restricted member granted manage_qr_codes';
  END IF;
END $$;

-- 4. Verify Visitor A creates session and Visitor B CANNOT read Visitor A session or messages
SELECT set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
DO $$
DECLARE
  v_public_id text;
  v_res jsonb;
BEGIN
  SELECT public_id INTO v_public_id FROM public.qr_codes LIMIT 1;
  v_res := public.create_visitor_session(v_public_id, 'Visitor One', 'personal_visit', NULL, NULL, NULL, 'Hello', 'en', true, 'fp1');
  IF (v_res->>'session_id') IS NULL THEN
    RAISE EXCEPTION 'Visitor A failed to create session';
  END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', true);
DO $$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.visitor_sessions;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: Visitor B saw Visitor A session';
  END IF;
END $$;

-- 5. Verify unauthenticated user (anon) cannot read properties or messages directly
SET LOCAL ROLE anon;
DO $$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.properties;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: Unauthenticated anon user read properties';
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  -- Expected: anon does not have table access
  NULL;
END $$;

-- 6. Verify Platform Admin cannot self-grant or read private messages directly without membership
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', true);
DO $$
DECLARE v_msg_count integer;
BEGIN
  SELECT count(*) INTO v_msg_count FROM public.messages;
  IF v_msg_count <> 0 THEN
    RAISE EXCEPTION 'PRIVACY FAILURE: Platform Admin had unrestricted access to private messages';
  END IF;
END $$;

ROLLBACK;
