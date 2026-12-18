-- NestDoor Migration 0001: Extensions, Custom Enums, and Utility Trigger Functions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Custom enums
DO $$ BEGIN
  CREATE TYPE public.app_language AS ENUM ('en', 'ml', 'hi', 'ar');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.platform_role_type AS ENUM ('admin', 'moderator');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.property_type AS ENUM (
    'house', 'apartment', 'villa', 'office', 'shop',
    'hostel', 'warehouse', 'rental_property', 'holiday_home', 'other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.availability_mode AS ENUM (
    'available', 'messages_only', 'do_not_disturb', 'custom_schedule', 'temporarily_unavailable'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.call_routing_mode AS ENUM (
    'simultaneous', 'primary_first', 'sequential', 'selected_only', 'messages_only'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.member_relationship AS ENUM (
    'owner', 'father', 'mother', 'spouse', 'son', 'daughter',
    'brother', 'sister', 'relative', 'caretaker', 'receptionist', 'employee', 'custom'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.invitation_status AS ENUM ('pending', 'accepted', 'expired', 'revoked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.entrance_type AS ENUM (
    'main_gate', 'front_door', 'back_door', 'side_entrance', 'apartment_entrance',
    'office_reception', 'shop_entrance', 'delivery_entrance', 'garage', 'custom'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.visit_purpose AS ENUM (
    'personal_visit', 'family_visit', 'friend', 'neighbour',
    'parcel_delivery', 'food_delivery', 'courier_delivery', 'postal_delivery',
    'maintenance', 'electrician', 'plumber', 'internet_technician',
    'sales_enquiry', 'official_visit', 'business_visit', 'urgent_matter', 'other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.visitor_session_status AS ENUM ('active', 'closed', 'expired', 'blocked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.doorbell_status AS ENUM (
    'pending', 'delivered', 'acknowledged', 'responded', 'missed', 'expired', 'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.message_type AS ENUM ('text', 'voice', 'video', 'photo', 'system', 'delivery_update');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.call_type AS ENUM ('audio', 'video');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.call_status AS ENUM (
    'requesting', 'ringing', 'accepted', 'connecting', 'connected',
    'reconnecting', 'rejected', 'cancelled', 'missed', 'failed', 'ended', 'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.delivery_type AS ENUM ('parcel', 'food', 'courier', 'grocery', 'postal', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.delivery_status AS ENUM (
    'requested', 'acknowledged', 'instructions_sent',
    'delivered_by_visitor', 'confirmed_by_homeowner', 'rejected', 'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_type AS ENUM (
    'doorbell_ringing', 'new_visitor', 'incoming_audio_call', 'incoming_video_call',
    'new_text_message', 'new_voice_message', 'new_video_message', 'new_photo',
    'delivery_notification', 'missed_call', 'visitor_acknowledgement',
    'family_invitation', 'system_announcement', 'storage_limit_warning'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Generic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;
