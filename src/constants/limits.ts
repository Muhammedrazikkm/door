import type {
  AppLanguage,
  DeliveryType,
  EntranceType,
  MemberRelationship,
  PropertyType,
  VisitPurpose,
} from "@/types/database";

export const APP_LIMITS = {
  MAX_TEXT_LENGTH: 2000,
  MAX_VOICE_SECONDS: 60,
  MAX_VOICE_BYTES: 1024 * 1024, // 1 MB
  MAX_VIDEO_SECONDS: 30,
  MAX_VIDEO_BYTES: 5 * 1024 * 1024, // 5 MB
  TARGET_PHOTO_BYTES: 500 * 1024, // 500 KB
  MAX_PHOTO_BYTES: 1024 * 1024, // 1 MB ceiling
  DEFAULT_CALL_TIMEOUT_SECONDS: 45,
  DEFAULT_MAX_CALL_SECONDS: 600,
  DEFAULT_USER_STORAGE_BYTES: 100 * 1024 * 1024, // 100 MB per user account
  DEFAULT_PROPERTY_STORAGE_BYTES: 100 * 1024 * 1024, // 100 MB fallback/alias
  MEDIA_RETENTION_DAYS: 7,
  TEXT_RETENTION_DAYS: 90,
  USAGE_WARNING_THRESHOLDS: [70, 85, 95],
} as const;

export const SUPPORTED_LANGUAGES: Array<{ code: AppLanguage; label: string; nativeLabel: string; dir: "ltr" | "rtl" }> = [
  { code: "en", label: "English", nativeLabel: "English", dir: "ltr" },
  { code: "ml", label: "Malayalam", nativeLabel: "മലയാളം", dir: "ltr" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी", dir: "ltr" },
  { code: "ar", label: "Arabic", nativeLabel: "العربية", dir: "rtl" },
];

export const COUNTRY_CODES = [
  { code: "+91", label: "India (+91)" },
] as const;

export const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "Asia/Singapore",
  "Australia/Sydney",
  "UTC",
];

export const PROPERTY_TYPES: Array<{ value: PropertyType; key: string }> = [
  { value: "house", key: "propertyTypes.house" },
  { value: "apartment", key: "propertyTypes.apartment" },
  { value: "villa", key: "propertyTypes.villa" },
  { value: "office", key: "propertyTypes.office" },
  { value: "shop", key: "propertyTypes.shop" },
  { value: "hostel", key: "propertyTypes.hostel" },
  { value: "warehouse", key: "propertyTypes.warehouse" },
  { value: "rental_property", key: "propertyTypes.rental_property" },
  { value: "holiday_home", key: "propertyTypes.holiday_home" },
  { value: "other", key: "propertyTypes.other" },
];

export const ENTRANCE_TYPES: Array<{ value: EntranceType; label: string }> = [
  { value: "main_gate", label: "Main Gate" },
  { value: "front_door", label: "Front Door" },
  { value: "back_door", label: "Back Door" },
  { value: "side_entrance", label: "Side Entrance" },
  { value: "apartment_entrance", label: "Apartment Entrance" },
  { value: "office_reception", label: "Office Reception" },
  { value: "shop_entrance", label: "Shop Entrance" },
  { value: "delivery_entrance", label: "Delivery Entrance" },
  { value: "garage", label: "Garage" },
  { value: "custom", label: "Custom Entrance" },
];

export const VISIT_PURPOSES: Array<{ value: VisitPurpose; label: string; isDelivery?: boolean }> = [
  { value: "personal_visit", label: "Personal visit" },
  { value: "family_visit", label: "Family visit" },
  { value: "friend", label: "Friend" },
  { value: "neighbour", label: "Neighbour" },
  { value: "parcel_delivery", label: "Parcel delivery", isDelivery: true },
  { value: "food_delivery", label: "Food delivery", isDelivery: true },
  { value: "courier_delivery", label: "Courier delivery", isDelivery: true },
  { value: "postal_delivery", label: "Postal delivery", isDelivery: true },
  { value: "maintenance", label: "Maintenance" },
  { value: "electrician", label: "Electrician" },
  { value: "plumber", label: "Plumber" },
  { value: "internet_technician", label: "Internet technician" },
  { value: "sales_enquiry", label: "Sales enquiry" },
  { value: "official_visit", label: "Official visit" },
  { value: "business_visit", label: "Business visit" },
  { value: "urgent_matter", label: "Urgent matter" },
  { value: "other", label: "Other" },
];

export const MEMBER_RELATIONSHIPS: Array<{ value: MemberRelationship; label: string }> = [
  { value: "father", label: "Father" },
  { value: "mother", label: "Mother" },
  { value: "spouse", label: "Spouse" },
  { value: "son", label: "Son" },
  { value: "daughter", label: "Daughter" },
  { value: "brother", label: "Brother" },
  { value: "sister", label: "Sister" },
  { value: "relative", label: "Relative" },
  { value: "caretaker", label: "Caretaker" },
  { value: "receptionist", label: "Receptionist" },
  { value: "employee", label: "Employee" },
  { value: "custom", label: "Custom Relationship" },
];

export const DELIVERY_TYPES: Array<{ value: DeliveryType; label: string }> = [
  { value: "parcel", label: "Parcel" },
  { value: "food", label: "Food" },
  { value: "courier", label: "Courier" },
  { value: "grocery", label: "Grocery" },
  { value: "postal", label: "Postal" },
  { value: "other", label: "Other" },
];

export const DEFAULT_QUICK_REPLIES = [
  "Please wait a moment.",
  "Please leave the parcel near the door.",
  "Please leave your message.",
  "Thank you for visiting.",
  "Please contact us later.",
  "We will respond shortly.",
];

export const FREE_STUN_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.l.google.com:19302" },
];
