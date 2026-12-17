/**
 * Tipagens completas do módulo Campainha Inteligente (Smart Doorbell)
 */

export type DoorbellCallStatus =
  | "RINGING"
  | "ANSWERED"
  | "DECLINED"
  | "MISSED"
  | "ENDED"
  | "TIMEOUT";

export type DoorbellCallEndReason =
  | "VISITOR_HANGUP"
  | "RESIDENT_HANGUP"
  | "TIMEOUT"
  | "DECLINED"
  | "ABANDONED"
  | "NETWORK_ERROR";

export type SignalType =
  | "offer"
  | "answer"
  | "ice-candidate"
  | "call:answered"
  | "call:ended"
  | "call:declined"
  | "call:ringing"
  | "ping";

export interface SignalMessage {
  id: number;
  callId: string;
  type: SignalType;
  sender: "visitor" | "resident";
  senderName?: string;
  payload?: any;
  timestamp: number;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface WebRtcIceConfig {
  iceServers: IceServerConfig[];
  iceTransportPolicy?: "all" | "relay";
  provider?: "cloudflare" | "coturn" | "stun";
  degraded?: boolean;
  unavailable?: boolean;
}

export interface DoorbellPublicData {
  id: string;
  slug: string;
  name: string;
  entrance: string;
  welcomeMessage: string | null;
  isActive: boolean;
  inQuietHours: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}

export interface DoorbellConfigInput {
  name: string;
  entrance?: string;
  welcomeMessage?: string;
  isActive?: boolean;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
}

export interface AddResidentInput {
  name: string;
  email: string;
  phone?: string;
  role?: "OWNER" | "RESIDENT";
}

export interface RegisterDeviceInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  deviceType?: "Mobile" | "Desktop" | "Tablet";
}
