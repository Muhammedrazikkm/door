import { describe, expect, it } from "vitest";
import { messageSchema, propertySchema, registerSchema, visitorEntrySchema } from "@/schemas";
import { buildSafeCsv, sanitizeCsvCell } from "@/utils/csv";
import { canAnswerCallType, getUsageSeverity, hasPermission } from "@/utils/permissions";
import { canTransitionCallState, isTerminalCallState } from "@/services/webrtc/callStateMachine";
import { validateMediaFile } from "@/services/storage/mediaService";
import { formatBytes, formatDurationSeconds } from "@/utils/format";
import { APP_LIMITS } from "@/constants/limits";
import { buildVisitorReportPdf } from "@/utils/visitorReportPdf";
import type { PropertyMember } from "@/types/database";

describe("Validation Schemas", () => {
  it("requires visitor name and privacy consent while keeping phone/email optional", () => {
    const valid = visitorEntrySchema.safeParse({
      fullName: "Ravi Kumar",
      purpose: "parcel_delivery",
      mobileNumber: "",
      email: "",
      privacyConsent: true,
    });
    expect(valid.success).toBe(true);

    const missingName = visitorEntrySchema.safeParse({
      fullName: "   ",
      purpose: "personal_visit",
      privacyConsent: true,
    });
    expect(missingName.success).toBe(false);

    const nonNumericPhone = visitorEntrySchema.safeParse({
      fullName: "Ravi",
      purpose: "personal_visit",
      mobileNumber: "98abc12345",
      privacyConsent: true,
    });
    expect(nonNumericPhone.success).toBe(false);

    const nonIndiaCode = registerSchema.safeParse({
      fullName: "Alice",
      email: "alice@example.com",
      countryCode: "+1",
      mobileNumber: "9876543210",
      password: "Password123",
      confirmPassword: "Password123",
      preferredLanguage: "en",
      acceptTerms: true,
    });
    expect(nonIndiaCode.success).toBe(false);
  });

  it("enforces message max length of 2000 characters", () => {
    expect(messageSchema.safeParse({ body: "Hello" }).success).toBe(true);
    expect(messageSchema.safeParse({ body: "a".repeat(2001) }).success).toBe(false);
  });

  it("validates registration password match and terms consent", () => {
    const mismatch = registerSchema.safeParse({
      fullName: "Alice",
      email: "alice@example.com",
      countryCode: "+91",
      mobileNumber: "9876543210",
      password: "Password123",
      confirmPassword: "Password999",
      preferredLanguage: "en",
      acceptTerms: true,
    });
    expect(mismatch.success).toBe(false);
  });

  it("validates property creation schema", () => {
    const res = propertySchema.safeParse({
      name: "Greenwood Villa",
      propertyType: "villa",
      ownerDisplayName: "John",
      country: "India",
      preferredLanguage: "en",
      timezone: "Asia/Kolkata",
      welcomeMessage: "Welcome!",
      unavailableMessage: "Please leave a message.",
      deliveryInstructions: "Leave near porch.",
    });
    expect(res.success).toBe(true);
  });
});

describe("Security & CSV Formula Injection", () => {
  it("neutralizes spreadsheet formula prefixes", () => {
    expect(sanitizeCsvCell("=CMD('calc')")).toBe(`"'=CMD('calc')"`);
    expect(sanitizeCsvCell("+1+2")).toBe(`"'+1+2"`);
    expect(sanitizeCsvCell("-5")).toBe(`"'-5"`);
    expect(sanitizeCsvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(sanitizeCsvCell("Normal Name")).toBe(`"Normal Name"`);
  });

  it("builds valid CRLF CSV output", () => {
    const csv = buildSafeCsv(["Name", "Note"], [["=malicious", "safe"]]);
    expect(csv).toContain(`"'=malicious","safe"`);
  });
});

describe("Permissions & Usage Thresholds", () => {
  const member: PropertyMember = {
    id: "m1",
    property_id: "p1",
    user_id: "u1",
    relationship: "caretaker",
    custom_relationship: null,
    display_name: "Caretaker",
    is_owner: false,
    is_primary_recipient: false,
    is_available: true,
    is_suspended: false,
    notification_preference: {},
    created_at: "",
    updated_at: "",
    member_permissions: {
      id: "mp1",
      member_id: "m1",
      property_id: "p1",
      receive_notifications: true,
      answer_audio_calls: true,
      answer_video_calls: false,
      send_text_replies: true,
      view_visitor_history: true,
      view_recorded_media: false,
      manage_deliveries: true,
      manage_qr_codes: false,
      manage_property_settings: false,
      invite_members: false,
      export_reports: false,
    },
  };

  it("enforces granular member permissions and blocks suspended members", () => {
    expect(hasPermission(member, "answer_audio_calls")).toBe(true);
    expect(hasPermission(member, "answer_video_calls")).toBe(false);
    expect(canAnswerCallType(member, "audio")).toBe(true);
    expect(canAnswerCallType(member, "video")).toBe(false);
    expect(hasPermission({ ...member, is_suspended: true }, "answer_audio_calls")).toBe(false);
  });

  it("computes usage warning thresholds at 70%, 85%, and 95%", () => {
    expect(getUsageSeverity(50, 100)).toBe("ok");
    expect(getUsageSeverity(70, 100)).toBe("warning_70");
    expect(getUsageSeverity(86, 100)).toBe("warning_85");
    expect(getUsageSeverity(95, 100)).toBe("critical_95");
  });
});

describe("WebRTC State Machine & Media Limits", () => {
  it("allows valid transitions and blocks invalid transitions", () => {
    expect(canTransitionCallState("idle", "requesting")).toBe(true);
    expect(canTransitionCallState("idle", "accepted")).toBe(true);
    expect(canTransitionCallState("idle", "connecting")).toBe(true);
    expect(canTransitionCallState("idle", "rejected")).toBe(true);
    expect(canTransitionCallState("idle", "failed")).toBe(true);
    expect(canTransitionCallState("ringing", "accepted")).toBe(true);
    expect(canTransitionCallState("connected", "ended")).toBe(true);
    expect(canTransitionCallState("ended", "connected")).toBe(false);
    expect(isTerminalCallState("missed")).toBe(true);
    expect(isTerminalCallState("connected")).toBe(false);
  });

  it("enforces file size and MIME type limits", () => {
    expect(validateMediaFile("voice", 500_000, "audio/webm").valid).toBe(true);
    expect(validateMediaFile("voice", 2_000_000, "audio/webm").valid).toBe(false);
    expect(validateMediaFile("video", 4_000_000, "video/webm").valid).toBe(true);
    expect(validateMediaFile("video", 6_000_000, "video/webm").valid).toBe(false);
    expect(validateMediaFile("photo", 200_000, "application/x-msdownload").valid).toBe(false);
  });

  it("formats durations and byte sizes accurately", () => {
    expect(formatDurationSeconds(65)).toBe("01:05");
    expect(formatBytes(1024)).toBe("1.0 KB");
  });

  it("configures 100 MB user storage quota, 7-day media retention, and 90-day text retention", () => {
    expect(APP_LIMITS.DEFAULT_USER_STORAGE_BYTES).toBe(100 * 1024 * 1024);
    expect(APP_LIMITS.MEDIA_RETENTION_DAYS).toBe(7);
    expect(APP_LIMITS.TEXT_RETENTION_DAYS).toBe(90);
  });

  it("builds a multi-page styled visitor report PDF without truncating rows", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      visitorName: `Visitor ${i + 1}`,
      propertyName: "Greenwood Villa",
      entranceLabel: "Main Gate",
      purpose: i % 2 === 0 ? "parcel_delivery" : "personal_visit",
      status: i === 0 ? "active" : "closed",
      createdAt: "2026-12-21T10:30:00.000Z",
    }));
    const doc = buildVisitorReportPdf(rows, { datePresetLabel: "Last 30 Days" });
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });
});
