import { type IntegrationMode, type PaymentTxStatus } from "@prisma/client";

export type PaymentProviderName = "mock" | "midtrans" | "xendit" | "mayar";

export interface CreatePaymentLinkInput {
  schoolId: string;
  invoiceId: string;
  invoiceNumber: string;
  amount: number;
  studentName: string;
  description: string;
  expiresInMinutes?: number;
}

export interface CreatePaymentLinkResult {
  provider: PaymentProviderName;
  mode: IntegrationMode;
  externalId: string;
  paymentUrl: string;
  expiresAt: Date;
}

export interface VerifyWebhookInput {
  rawBody: string;
  signature: string | null;
}

export interface VerifiedPaymentWebhook {
  provider: PaymentProviderName;
  mode: IntegrationMode;
  externalId: string;
  status: Exclude<PaymentTxStatus, "pending">;
  amount: number;
  paidAt: Date;
  rawPayload: Record<string, unknown>;
}

export interface PaymentGateway {
  readonly provider: PaymentProviderName;
  readonly mode: IntegrationMode;
  createPaymentLink(input: CreatePaymentLinkInput): Promise<CreatePaymentLinkResult>;
  verifyWebhook(input: VerifyWebhookInput): Promise<VerifiedPaymentWebhook>;
}
