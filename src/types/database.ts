export type AppLanguage = "en" | "ml" | "hi" | "ar";
export type PlatformRoleType = "admin" | "moderator";
export type PropertyType =
  | "house"
  | "apartment"
  | "villa"
  | "office"
  | "shop"
  | "hostel"
  | "warehouse"
  | "rental_property"
  | "holiday_home"
  | "other";
export type AvailabilityMode =
  | "available"
  | "messages_only"
  | "do_not_disturb"
  | "custom_schedule"
  | "temporarily_unavailable";
export type CallRoutingMode =
  | "simultaneous"
  | "primary_first"
  | "sequential"
  | "selected_only"
  | "messages_only";
export type MemberRelationship =
  | "owner"
  | "father"
  | "mother"
  | "spouse"
  | "son"
  | "daughter"
  | "brother"
  | "sister"
  | "relative"
  | "caretaker"
  | "receptionist"
  | "employee"
  | "custom";
export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked";
export type EntranceType =
  | "main_gate"
  | "front_door"
  | "back_door"
  | "side_entrance"
  | "apartment_entrance"
  | "office_reception"
  | "shop_entrance"
  | "delivery_entrance"
  | "garage"
  | "custom";
export type VisitPurpose =
  | "personal_visit"
  | "family_visit"
  | "friend"
  | "neighbour"
  | "parcel_delivery"
  | "food_delivery"
  | "courier_delivery"
  | "postal_delivery"
  | "maintenance"
  | "electrician"
  | "plumber"
  | "internet_technician"
  | "sales_enquiry"
  | "official_visit"
  | "business_visit"
  | "urgent_matter"
  | "other";
export type VisitorSessionStatus = "active" | "closed" | "expired" | "blocked";
export type DoorbellStatus =
  | "pending"
  | "delivered"
  | "acknowledged"
  | "responded"
  | "missed"
  | "expired"
  | "cancelled";
export type MessageType = "text" | "voice" | "video" | "photo" | "system" | "delivery_update";
export type CallType = "audio" | "video";
export type CallStatus =
  | "requesting"
  | "ringing"
  | "accepted"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "rejected"
  | "cancelled"
  | "missed"
  | "failed"
  | "ended"
  | "expired";
export type DeliveryType = "parcel" | "food" | "courier" | "grocery" | "postal" | "other";
export type DeliveryStatus =
  | "requested"
  | "acknowledged"
  | "instructions_sent"
  | "delivered_by_visitor"
  | "confirmed_by_homeowner"
  | "rejected"
  | "cancelled";
export type NotificationType =
  | "doorbell_ringing"
  | "new_visitor"
  | "incoming_audio_call"
  | "incoming_video_call"
  | "new_text_message"
  | "new_voice_message"
  | "new_video_message"
  | "new_photo"
  | "delivery_notification"
  | "missed_call"
  | "visitor_acknowledgement"
  | "family_invitation"
  | "system_announcement"
  | "storage_limit_warning";

export interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  email_verified: boolean;
  country_code: string;
  mobile_number: string | null;
  mobile_verified: boolean;
  preferred_language: AppLanguage;
  timezone: string;
  avatar_path: string | null;
  is_anonymous: boolean;
  is_suspended: boolean;
  suspension_reason: string | null;
  suspended_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Property {
  id: string;
  owner_id: string;
  name: string;
  property_type: PropertyType;
  owner_display_name: string;
  primary_country_code: string;
  primary_contact_number: string | null;
  primary_email: string | null;
  country: string;
  state: string;
  city: string;
  address_line: string | null;
  postal_code: string | null;
  image_path: string | null;
  logo_path: string | null;
  preferred_language: AppLanguage;
  timezone: string;
  welcome_message: string;
  unavailable_message: string;
  delivery_instructions: string;
  is_active: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface PropertyContact {
  id: string;
  property_id: string;
  contact_name: string;
  relationship_or_designation: string;
  country_code: string;
  mobile_number: string | null;
  email: string | null;
  is_primary: boolean;
  notify_enabled: boolean;
  display_publicly: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemberPermissions {
  id: string;
  member_id: string;
  property_id: string;
  receive_notifications: boolean;
  answer_audio_calls: boolean;
  answer_video_calls: boolean;
  send_text_replies: boolean;
  view_visitor_history: boolean;
  view_recorded_media: boolean;
  manage_deliveries: boolean;
  manage_qr_codes: boolean;
  manage_property_settings: boolean;
  invite_members: boolean;
  export_reports: boolean;
}

export interface PropertyMember {
  id: string;
  property_id: string;
  user_id: string;
  relationship: MemberRelationship;
  custom_relationship: string | null;
  display_name: string;
  is_owner: boolean;
  is_primary_recipient: boolean;
  is_available: boolean;
  is_suspended: boolean;
  notification_preference: Record<string, boolean>;
  created_at: string;
  updated_at: string;
  member_permissions?: MemberPermissions;
}

export interface PropertySettings {
  id: string;
  property_id: string;
  availability_mode: AvailabilityMode;
  call_routing_mode: CallRoutingMode;
  selected_member_ids: string[];
  enable_doorbell: boolean;
  enable_text_messages: boolean;
  enable_audio_calls: boolean;
  enable_video_calls: boolean;
  enable_voice_messages: boolean;
  enable_video_messages: boolean;
  enable_photo_messages: boolean;
  enable_delivery_mode: boolean;
  max_call_duration_seconds: number;
  ring_timeout_seconds: number;
  doorbell_cooldown_seconds: number;
  visitor_session_duration_minutes: number;
  max_video_resolution: "360p" | "480p" | "720p";
  auto_reply_enabled: boolean;
  auto_reply_message: string | null;
  show_notification_preview: boolean;
  require_visitor_phone: boolean;
}

export interface QrCodeRecord {
  id: string;
  property_id: string;
  public_id: string;
  label: string;
  entrance_type: EntranceType;
  custom_entrance_name: string | null;
  entrance_welcome_message: string | null;
  enabled_methods: Record<string, boolean>;
  is_active: boolean;
  disabled_reason: string | null;
  revoked_at: string | null;
  scan_count: number;
  last_scanned_at: string | null;
  poster_config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface VisitorSession {
  id: string;
  property_id: string;
  qr_code_id: string;
  visitor_auth_uid: string;
  status: VisitorSessionStatus;
  purpose: VisitPurpose;
  language: AppLanguage;
  doorbell_count: number;
  message_count: number;
  call_count: number;
  attachment_count: number;
  last_activity_at: string;
  expires_at: string;
  ended_at: string | null;
  created_at: string;
  visitor_details?: VisitorDetails | null;
}

export interface VisitorDetails {
  id: string;
  session_id: string;
  property_id: string;
  full_name: string;
  country_code: string | null;
  mobile_number: string | null;
  email: string | null;
  purpose_description: string | null;
  privacy_consent_accepted: boolean;
  created_at: string;
}

export interface Conversation {
  id: string;
  property_id: string;
  qr_code_id: string;
  session_id: string;
  status: "open" | "closed" | "archived";
  assigned_member_id: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  unread_owner_count: number;
  unread_visitor_count: number;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  property_id: string;
  sender_user_id: string;
  sender_role: "visitor" | "member" | "system";
  sender_display_name: string;
  message_type: MessageType;
  body: string | null;
  client_idempotency_key: string | null;
  is_deleted: boolean;
  created_at: string;
  media_attachments?: MediaAttachment[];
}

export interface MediaAttachment {
  id: string;
  property_id: string;
  session_id: string;
  conversation_id: string | null;
  message_id: string | null;
  uploader_user_id: string;
  media_kind: "voice" | "video" | "photo";
  bucket_name: "visitor-photos" | "voice-messages" | "video-messages";
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  duration_seconds: number | null;
  caption: string | null;
  upload_status: "authorized" | "uploaded" | "failed" | "expired" | "deleted";
  expires_at: string;
  created_at: string;
}

export interface DoorbellEvent {
  id: string;
  property_id: string;
  qr_code_id: string;
  session_id: string;
  conversation_id: string | null;
  visitor_name: string;
  status: DoorbellStatus;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  responded_at: string | null;
  quick_reply_text: string | null;
  expires_at: string;
  created_at: string;
}

export interface CallRecord {
  id: string;
  property_id: string;
  qr_code_id: string;
  session_id: string;
  conversation_id: string | null;
  initiator_user_id: string;
  answered_by_user_id: string | null;
  call_type: CallType;
  status: CallStatus;
  end_reason: string | null;
  ring_timeout_seconds: number;
  max_duration_seconds: number;
  ringing_started_at: string;
  accepted_at: string | null;
  connected_at: string | null;
  ended_at: string | null;
  duration_seconds: number;
  expires_at: string;
  created_at: string;
}

export interface DeliveryRequest {
  id: string;
  property_id: string;
  qr_code_id: string;
  session_id: string;
  conversation_id: string | null;
  delivery_type: DeliveryType;
  visitor_name: string;
  mobile_number: string | null;
  delivery_company: string | null;
  tracking_reference: string | null;
  description: string | null;
  photo_attachment_id: string | null;
  status: DeliveryStatus;
  homeowner_instruction: string | null;
  handled_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  property_id: string | null;
  notification_type: NotificationType;
  title: string;
  body: string;
  deep_link: string;
  tag: string | null;
  related_entity_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  id: string;
  user_id: string;
  enable_web_push: boolean;
  enable_in_app_sound: boolean;
  doorbell_alerts: boolean;
  call_alerts: boolean;
  message_alerts: boolean;
  delivery_alerts: boolean;
  system_alerts: boolean;
  show_lockscreen_preview: boolean;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
}

export interface StorageUsage {
  id: string;
  property_id: string;
  estimated_bytes: number;
  voice_bytes: number;
  video_bytes: number;
  photo_bytes: number;
  property_asset_bytes: number;
  file_count: number;
  updated_at: string;
}
