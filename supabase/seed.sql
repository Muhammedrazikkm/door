-- NestDoor Default Seed Data (Safe for empty Supabase project)

INSERT INTO public.system_settings (key, value, description)
VALUES
  ('limits', '{
    "max_properties_per_account": 5,
    "max_members_per_property": 15,
    "max_qr_codes_per_property": 10,
    "max_visitor_sessions_per_day": 100,
    "max_storage_per_user_bytes": 104857600,
    "max_storage_per_property_bytes": 104857600,
    "max_platform_storage_bytes": 838860800,
    "max_text_length": 2000,
    "max_voice_seconds": 60,
    "max_voice_bytes": 1048576,
    "max_video_seconds": 30,
    "max_video_bytes": 5242880,
    "target_photo_bytes": 512000,
    "default_call_timeout_seconds": 45,
    "default_max_call_seconds": 600
  }'::jsonb, 'Configurable application-level free-tier limits'),
  ('features', '{
    "enable_audio_calls": false,
    "enable_video_calls": false
  }'::jsonb, 'Platform-wide live audio/video call feature toggles')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.retention_policies (policy_key, description, retention_days, is_enabled)
VALUES
  ('visitor_media', 'Recorded voice messages, video messages, and visitor photos', 7, true),
  ('text_messages', 'Visitor and homeowner text message history', 90, true),
  ('notifications', 'In-app notification history', 30, true),
  ('visitor_sessions', 'Expired visitor session metadata', 90, true),
  ('audit_logs', 'Security and administrative audit logs', 365, true)
ON CONFLICT (policy_key) DO NOTHING;

INSERT INTO public.quick_replies (property_id, language, label, message_text, sort_order, is_system_default)
VALUES
  (NULL, 'en', 'Wait a moment', 'Please wait a moment, someone is coming to check.', 1, true),
  (NULL, 'en', 'Leave parcel', 'Please leave the parcel near the door and send a photo.', 2, true),
  (NULL, 'en', 'Leave a message', 'Please leave your message here and we will respond shortly.', 3, true),
  (NULL, 'en', 'Thank you', 'Thank you for visiting!', 4, true),
  (NULL, 'ml', 'ദയവായി കാത്തിരിക്കുക', 'ദയവായി ഒരു നിമിഷം കാത്തിരിക്കുക, ഞങ്ങൾ ഉടൻ പ്രതികരിക്കും.', 1, true),
  (NULL, 'ml', 'പാഴ്സൽ വാതിലിനടുത്ത് വെക്കുക', 'ദയവായി പാഴ്സൽ വാതിലിനടുത്ത് വെച്ച് ഒരു ഫോട്ടോ അയക്കുക.', 2, true),
  (NULL, 'hi', 'कृपया प्रतीक्षा करें', 'कृपया एक क्षण प्रतीक्षा करें, हम अभी जवाब दे रहे हैं।', 1, true),
  (NULL, 'hi', 'पार्सल दरवाजे के पास रखें', 'कृपया पार्सल दरवाजे के पास रखें और एक फोटो भेजें।', 2, true),
  (NULL, 'ar', 'يرجى الانتظار', 'يرجى الانتظار لحظة، سنرد عليك قريباً.', 1, true),
  (NULL, 'ar', 'اترك الطرد عند الباب', 'يرجى ترك الطرد عند الباب وإرسال صورة.', 2, true)
ON CONFLICT DO NOTHING;

-- Note: To promote the initial Platform Administrator after registering via the UI:
-- INSERT INTO public.platform_roles (user_id, role)
-- SELECT id, 'admin'::public.platform_role_type FROM auth.users WHERE email = 'admin@yourdomain.com';
