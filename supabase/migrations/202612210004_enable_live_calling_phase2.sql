-- NestDoor Migration 202612210004: Enable Phase 2 live audio & video calling platform-wide

INSERT INTO public.system_settings (key, value, description)
VALUES (
  'features',
  '{"enable_audio_calls": true, "enable_video_calls": true}'::jsonb,
  'Platform-wide live WebRTC audio/video calling feature toggles'
)
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  description = EXCLUDED.description,
  updated_at = timezone('utc', now());
