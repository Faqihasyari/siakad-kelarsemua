import { type IntegrationMode, type WaChannel, type WaMessageType, type WaStatus } from "@prisma/client";

export type WaProviderName = "mock" | "fonnte" | "wablas";

export interface SendWaInput {
  to: string;
  message: string;
}

export interface SendWaResult {
  ok: boolean;
  provider: WaProviderName;
  mode: IntegrationMode;
  status: Extract<WaStatus, "sent" | "failed">;
  providerMessageId: string | null;
  errorMessage?: string;
}

export interface WhatsAppGateway {
  readonly provider: WaProviderName;
  readonly mode: IntegrationMode;
  sendMessage(input: SendWaInput): Promise<SendWaResult>;
}

export interface DispatchWaNotificationInput {
  schoolId: string;
  studentId: string;
  sentByUserId: string;
  recipientNumber: string;
  messageType: WaMessageType;
  messageBody: string;
  referenceDate?: Date;
  preferFallbackWaMe?: boolean;
}

export interface DispatchWaNotificationResult {
  channel: WaChannel;
  mode: IntegrationMode;
  status: WaStatus;
  waMeUrl: string | null;
  waLogId: string;
}
