import { SubscriptionBlockedError } from "@/lib/auth/tenant";
import { db, getSchoolAccessInfo } from "@/lib/db";
import { env } from "@/lib/env";
import { MockWhatsAppGateway } from "./mock";
import {
  type DispatchWaNotificationInput,
  type DispatchWaNotificationResult,
  type WhatsAppGateway,
} from "./types";
import { buildWaMeLink, normalizeWaNumber } from "./utils";

/**
 * Factory adapter WhatsApp Gateway (`CLAUDE.md` 3.6).
 * Selalu jatuh aman ke `MockWhatsAppGateway` selama mode `sandbox` atau provider `mock`.
 */
export function getWhatsAppGateway(): WhatsAppGateway {
  if (env.WA_GATEWAY_MODE !== "production" || env.WA_PROVIDER === "mock") {
    return new MockWhatsAppGateway();
  }

  // Provider production (Fonnte/Wablas) akan diaktifkan saat fase go-live setelah MVP.
  throw new Error(
    `Provider WhatsApp production '${env.WA_PROVIDER}' belum diimplementasikan.`
  );
}

/**
 * Mengirim atau menyiapkan notifikasi WA wali murid dan mencatatnya ke `wa_logs`
 * sesuai dua jalur di `PRD.md` Modul 6:
 * - Jalur A (`gateway`): aktif jika feature flag `whatsapp_notification` menyala dan `preferFallbackWaMe` false.
 * - Jalur B (`wa_me`): fallback gratis selalu tersedia walau flag mati.
 */
export async function dispatchWaNotification(
  input: DispatchWaNotificationInput,
  gateway: WhatsAppGateway = getWhatsAppGateway()
): Promise<DispatchWaNotificationResult> {
  const normalized = normalizeWaNumber(input.recipientNumber);
  if (!normalized) {
    throw new Error("Nomor WhatsApp wali murid belum diisi atau tidak valid.");
  }

  const school = await getSchoolAccessInfo(input.schoolId);
  if (
    !school ||
    school.subscriptionStatus === "suspended" ||
    school.subscriptionStatus === "expired"
  ) {
    throw new SubscriptionBlockedError(
      school?.subscriptionStatus ?? "suspended"
    );
  }

  const tenantDb = db.forTenant(input.schoolId);
  const gatewayFlagOn = Boolean(school.featureFlags.whatsapp_notification);
  const useGateway = gatewayFlagOn && !input.preferFallbackWaMe;

  if (useGateway) {
    const result = await gateway.sendMessage({
      to: normalized,
      message: input.messageBody,
    });

    const log = await tenantDb.waLog.create({
      data: {
        schoolId: input.schoolId,
        studentId: input.studentId,
        messageType: input.messageType,
        referenceDate: input.referenceDate ?? null,
        recipientNumber: normalized,
        messageBody: input.messageBody,
        channel: "gateway",
        provider: result.provider,
        mode: result.mode,
        status: result.status,
        providerMessageId: result.providerMessageId,
        errorMessage: result.errorMessage ?? null,
        sentBy: input.sentByUserId,
        sentAt: result.ok ? new Date() : null,
      },
      select: { id: true, status: true, mode: true },
    });

    return {
      channel: "gateway",
      mode: log.mode,
      status: log.status,
      waMeUrl: null,
      waLogId: log.id,
    };
  }

  const waMeUrl = buildWaMeLink(normalized, input.messageBody);
  const log = await tenantDb.waLog.create({
    data: {
      schoolId: input.schoolId,
      studentId: input.studentId,
      messageType: input.messageType,
      referenceDate: input.referenceDate ?? null,
      recipientNumber: normalized,
      messageBody: input.messageBody,
      channel: "wa_me",
      provider: "wa_me",
      mode: env.WA_GATEWAY_MODE,
      status: "link_generated",
      sentBy: input.sentByUserId,
      sentAt: new Date(),
    },
    select: { id: true, status: true, mode: true },
  });

  return {
    channel: "wa_me",
    mode: log.mode,
    status: log.status,
    waMeUrl,
    waLogId: log.id,
  };
}

export { MockWhatsAppGateway } from "./mock";
export { buildWaMeLink, maskWaNumber, normalizeWaNumber } from "./utils";
export type * from "./types";
