import type { MemberPermissions, PropertyMember } from "@/types/database";

export type PermissionKey = keyof Omit<MemberPermissions, "id" | "member_id" | "property_id">;

export function hasPermission(member: PropertyMember | null | undefined, perm: PermissionKey): boolean {
  if (!member || member.is_suspended) return false;
  if (member.is_owner) return true;
  return Boolean(member.member_permissions?.[perm]);
}

export function canAnswerCallType(member: PropertyMember | null | undefined, callType: "audio" | "video"): boolean {
  return callType === "video"
    ? hasPermission(member, "answer_video_calls")
    : hasPermission(member, "answer_audio_calls");
}

export function getUsageSeverity(used: number, limit: number): "ok" | "warning_70" | "warning_85" | "critical_95" {
  if (limit <= 0) return "ok";
  const pct = (used / limit) * 100;
  if (pct >= 95) return "critical_95";
  if (pct >= 85) return "warning_85";
  if (pct >= 70) return "warning_70";
  return "ok";
}
