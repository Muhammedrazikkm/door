import type { CallMachineState } from "@/types/app";

const VALID_TRANSITIONS: Record<CallMachineState, CallMachineState[]> = {
  idle: ["requesting", "ringing"],
  requesting: ["ringing", "cancelled", "failed", "expired"],
  ringing: ["accepted", "rejected", "cancelled", "missed", "expired", "failed"],
  accepted: ["connecting", "connected", "ended", "failed"],
  connecting: ["connected", "reconnecting", "failed", "ended"],
  connected: ["reconnecting", "ended", "failed"],
  reconnecting: ["connected", "failed", "ended"],
  rejected: ["idle"],
  cancelled: ["idle"],
  missed: ["idle"],
  failed: ["idle"],
  ended: ["idle"],
  expired: ["idle"],
};

export function canTransitionCallState(from: CallMachineState, to: CallMachineState): boolean {
  if (from === to) return true;
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isTerminalCallState(state: CallMachineState): boolean {
  return ["rejected", "cancelled", "missed", "failed", "ended", "expired"].includes(state);
}
