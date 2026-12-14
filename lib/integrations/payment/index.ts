import {
  applyPaymentWebhookTransaction,
  findPaymentTransactionByExternalId,
  getSchoolAccessInfo,
  isFeatureEnabled,
} from "@/lib/db";
import { env } from "@/lib/env";
import { MockPaymentGateway } from "./mock";
import { type PaymentGateway, type VerifyWebhookInput } from "./types";

/**
 * Factory adapter Payment Gateway (`CLAUDE.md` 3.6).
 * Selalu jatuh aman ke `MockPaymentGateway` selama mode `sandbox` atau provider `mock`.
 */
export function getPaymentGateway(): PaymentGateway {
  if (env.PAYMENT_GATEWAY_MODE !== "production" || env.PAYMENT_PROVIDER === "mock") {
    return new MockPaymentGateway();
  }

  // Provider production (Midtrans/Xendit/Mayar) akan diaktifkan saat fase go-live setelah MVP.
  throw new Error(
    `Provider payment production '${env.PAYMENT_PROVIDER}' belum diimplementasikan.`
  );
}

export interface ProcessWebhookResult {
  idempotentReplay: boolean;
  schoolId: string;
  transactionId: string;
  invoiceId: string;
  status: "paid" | "failed" | "expired";
}

/**
 * Memproses webhook pembayaran secara idempoten (`CLAUDE.md` 3.5 & 3.6, `DATABASE.md` 4.3).
 *
 * - Memverifikasi signature webhook lewat adapter.
 * - Mengambil `school_id` dari record `payment_transactions` di database, BUKAN dari payload webhook.
 * - Memvalidasi status langganan sekolah dan feature flag `online_payment_gateway`.
 * - Menjalankan transaksi atomik lewat helper `applyPaymentWebhookTransaction` di `lib/db`.
 */
export async function processPaymentWebhook(
  input: VerifyWebhookInput,
  gateway: PaymentGateway = getPaymentGateway()
): Promise<ProcessWebhookResult> {
  const verified = await gateway.verifyWebhook(input);

  const txRecord = await findPaymentTransactionByExternalId(
    verified.provider,
    verified.mode,
    verified.externalId
  );

  if (!txRecord) {
    throw new Error(
      `Transaksi payment '${verified.externalId}' tidak ditemukan.`
    );
  }

  // CLAUDE.md 3.6: school_id diambil dari database, bukan payload webhook.
  const school = await getSchoolAccessInfo(txRecord.schoolId);
  if (
    !school ||
    school.subscriptionStatus === "suspended" ||
    school.subscriptionStatus === "expired"
  ) {
    throw new Error("Sekolah tidak aktif atau langganan terblokir.");
  }

  const enabled = await isFeatureEnabled(
    txRecord.schoolId,
    "online_payment_gateway"
  );
  if (!enabled) {
    throw new Error("Fitur online_payment_gateway tidak aktif untuk sekolah ini.");
  }

  if (verified.amount !== txRecord.amount) {
    throw new Error("Nominal webhook tidak cocok dengan nominal transaksi.");
  }

  const txOutcome = await applyPaymentWebhookTransaction({
    transactionId: txRecord.id,
    schoolId: txRecord.schoolId,
    invoiceId: txRecord.invoiceId,
    provider: verified.provider,
    mode: verified.mode,
    status: verified.status,
    amount: verified.amount,
    paidAt: verified.paidAt,
    rawPayload: verified.rawPayload,
  });

  return {
    idempotentReplay: txOutcome.idempotentReplay,
    schoolId: txRecord.schoolId,
    transactionId: txRecord.id,
    invoiceId: txRecord.invoiceId,
    status: txOutcome.status,
  };
}

export {
  getSandboxWebhookSecret,
  isPaymentSimulationAllowed,
  MockPaymentGateway,
  signMockPaymentWebhook,
} from "./mock";
export type * from "./types";
