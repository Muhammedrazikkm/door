-- NestDoor Migration 0008: Private Storage Buckets & Policies

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('property-assets', 'property-assets', false, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('visitor-photos', 'visitor-photos', false, 1048576, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('voice-messages', 'voice-messages', false, 1048576, ARRAY['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']),
  ('video-messages', 'video-messages', false, 5242880, ARRAY['video/webm', 'video/mp4'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Property assets: property_id is first path segment (<property_id>/logo.webp)
CREATE POLICY "Property members view property assets" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'property-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.is_property_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

CREATE POLICY "Property managers upload property assets" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'property-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.has_property_permission(((storage.foldername(name))[1])::uuid, 'manage_property_settings', auth.uid())
  );

CREATE POLICY "Property managers delete property assets" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'property-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.has_property_permission(((storage.foldername(name))[1])::uuid, 'manage_property_settings', auth.uid())
  );

-- Visitor media buckets: path format <property_id>/<session_id>/<uuid>.<ext>
CREATE POLICY "Authorized upload of visitor media" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('visitor-photos', 'voice-messages', 'video-messages')
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.media_attachments ma
      WHERE ma.bucket_name = bucket_id
        AND ma.storage_path = name
        AND ma.uploader_user_id = auth.uid()
        AND ma.upload_status = 'authorized'
    )
  );

CREATE POLICY "Authorized download of visitor media" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('visitor-photos', 'voice-messages', 'video-messages')
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (
      public.has_property_permission(((storage.foldername(name))[1])::uuid, 'view_recorded_media', auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.media_attachments ma
        WHERE ma.storage_path = name AND ma.uploader_user_id = auth.uid()
      )
    )
  );

CREATE POLICY "Owners delete visitor media" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('visitor-photos', 'voice-messages', 'video-messages')
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.is_property_owner(((storage.foldername(name))[1])::uuid, auth.uid())
  );
