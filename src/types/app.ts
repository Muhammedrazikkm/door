import type { AppLanguage, CallStatus, EntranceType } from "./database";

export type ThemeMode = "light" | "dark";

export interface PublicQrResolution {
  valid: boolean;
  reason?: string;
  qr_code_id?: string;
  property_id?: string;
  property_display_name?: string;
  owner_display_name?: string;
  entrance_label?: string;
  entrance_type?: EntranceType;
  welcome_message?: string;
  unavailable_message?: string;
  delivery_instructions?: string;
  preferred_language?: AppLanguage;
  logo_path?: string | null;
  require_visitor_phone?: boolean;
  public_contacts?: Array<{
    contact_name: string;
    relationship: string;
    mobile_number: string | null;
    email: string | null;
  }>;
  methods?: {
    doorbell: boolean;
    text: boolean;
    audio: boolean;
    video: boolean;
    voice: boolean;
    video_message: boolean;
    photo: boolean;
    delivery: boolean;
  };
}

export type PosterPaperSize = "A4" | "A5" | "A6" | "Letter" | "Custom";
export type PosterOrientation = "portrait" | "landscape";

export interface PosterConfig {
  propertyName: string;
  entranceName: string;
  heading: string;
  description: string;
  instructions: string;
  qrSize: number;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontStyle: "modern" | "classic" | "bold";
  showBorder: boolean;
  showIcons: boolean;
  showLogo: boolean;
  logoDataUrl?: string | null;
  language: AppLanguage;
  paperSize: PosterPaperSize;
  orientation: PosterOrientation;
  customWidthMm?: number;
  customHeightMm?: number;
}

export type CallMachineState = CallStatus | "idle";

export interface CallStateContext {
  callId: string | null;
  state: CallMachineState;
  callType: "audio" | "video";
  remoteUserId: string | null;
  startedAt: number | null;
  connectedAt: number | null;
  error: string | null;
}

export interface FeatureAuditEntry {
  feature: string;
  location: string;
  databaseDependency: string;
  securityControls: string;
  testCoverage: string;
  status:
    | "Implemented and tested"
    | "Implemented, manual verification required"
    | "Implemented, external configuration required"
    | "Blocked";
  externalConfig: string;
  knownLimitations: string;
}
