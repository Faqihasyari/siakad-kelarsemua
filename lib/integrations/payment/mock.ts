import crypto from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";
import {
  type CreatePaymentLinkInput,
  type CreatePaymentLinkResult,
  type PaymentGateway,
  type VerifiedPaymentWebhook,
  type VerifyWebhookInput,
} from "./types";

const mockWebhookPayloadSchema = z.object({
  externalId: z.string().trim().min(3),
  status: z.enum(["paid", "failed", "expired"]),
  amount: z.number().int().positive(),
  paidAt: z.string().datetime().optional(),
});

let ephemeralSandboxWebhookSecret: string | null = null;

/** Mengembalikan secret webhook sandbox (acak per proses jika env kosong; tidak pernah statis di repo). */
export function getSandboxWebhookSecret(): string {
  if (env.PAYMENT_SANDBOX_WEBHOOK_SECRET) {
    return env.PAYMENT_SANDBOX_WEBHOOK_SECRET;
  }
  ephemeralSandboxWebhookSecret ??= crypto.randomBytes(32).toString("hex");
  return ephemeralSandboxWebhookSecret;
}

/** Menentukan apakah halaman & aksi simulasi pembayaran sandbox boleh dijalankan. */
export function isPaymentSimulationAllowed(
  mode: "sandbox" | "production" = env.PAYMENT_GATEWAY_MODE
): boolean {
  return mode !== "production";
}

/** Menghitung tanda tangan HMAC-SHA256 untuk payload webhook sandbox mock. */
export function signMockPaymentWebhook(rawBody: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

/**
 * Adapter Payment Gateway mode sandbox/mock (biaya Rp 0, tanpa panggilan jaringan eksternal).
 */
export class MockPaymentGateway implements PaymentGateway {
  readonly provider = "mock" as const;
  readonly mode = "sandbox" as const;
  private readonly appUrl: string;
  private readonly webhookSecret: string;

  constructor(options?: { appUrl?: string; webhookSecret?: string }) {
    this.appUrl = options?.appUrl ?? env.NEXT_PUBLIC_APP_URL;
    this.webhookSecret =
      options?.webhookSecret || getSandboxWebhookSecret();
  }

  async createPaymentLink(
    input: CreatePaymentLinkInput
  ): Promise<CreatePaymentLinkResult> {
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      throw new Error("Nominal payment link harus bilangan bulat positif.");
    }

    const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
    const externalId = `SBX-PAY-${Date.now()}-${suffix}`;
    const expiresInMinutes = input.expiresInMinutes ?? 60 * 24;
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);
    const paymentUrl = `${this.appUrl}/bendahara/pembayaran/simulasi/${externalId}`;

    return {
      provider: this.provider,
      mode: this.mode,
      externalId,
      paymentUrl,
      expiresAt,
    };
  }

  async verifyWebhook(input: VerifyWebhookInput): Promise<VerifiedPaymentWebhook> {
    if (this.webhookSecret) {
      if (!input.signature) {
        throw new Error("Signature webhook tidak ditemukan.");
      }
      const expected = signMockPaymentWebhook(input.rawBody, this.webhookSecret);
      const actualBuf = Buffer.from(input.signature, "utf8");
      const expectedBuf = Buffer.from(expected, "utf8");
      if (
        actualBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(actualBuf, expectedBuf)
      ) {
        throw new Error("Signature webhook tidak valid.");
      }
    }

    const jsonPayload: unknown = JSON.parse(input.rawBody);
    const parsed = mockWebhookPayloadSchema.parse(jsonPayload);

    return {
      provider: this.provider,
      mode: this.mode,
      externalId: parsed.externalId,
      status: parsed.status,
      amount: parsed.amount,
      paidAt: parsed.paidAt ? new Date(parsed.paidAt) : new Date(),
      rawPayload: jsonPayload as Record<string, unknown>,
    };
  }
}
