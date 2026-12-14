"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSchoolRole } from "@/lib/auth";
import {
  createInvoicePaymentLinkForSchool,
  deleteFeeTypeForSchool,
  generateInvoicesForSchool,
  getSandboxPaymentSimulationDetail,
  recordManualPaymentService,
  upsertFeeTypeForSchool,
  voidInvoiceService,
} from "@/lib/finance";
import {
  getSandboxWebhookSecret,
  isPaymentSimulationAllowed,
  processPaymentWebhook,
  signMockPaymentWebhook,
} from "@/lib/integrations/payment";

export interface BendaharaActionResult {
  ok: boolean;
  message: string;
}

export interface PaymentLinkActionResult extends BendaharaActionResult {
  paymentUrl?: string;
  externalId?: string;
}

export interface SimulateWebhookActionResult extends BendaharaActionResult {
  idempotentReplay?: boolean;
  status?: "paid" | "failed" | "expired";
}

function getFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message ?? "Input tidak valid.";
  }
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}

export async function upsertFeeTypeAction(input: {
  id?: string;
  name: string;
  defaultAmount: number;
  billingCycle: "monthly" | "one_time";
}): Promise<BendaharaActionResult> {
  const ctx = await requireSchoolRole(["treasurer"]);
  try {
    await upsertFeeTypeForSchool(ctx.schoolId, input);
    revalidatePath("/bendahara");
    return {
      ok: true,
      message: input.id
        ? "Jenis biaya berhasil diperbarui."
        : "Jenis biaya baru berhasil ditambahkan.",
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menyimpan jenis biaya."),
    };
  }
}

export async function deleteFeeTypeAction(
  feeTypeId: string
): Promise<BendaharaActionResult> {
  const ctx = await requireSchoolRole(["treasurer"]);
  try {
    await deleteFeeTypeForSchool(ctx.schoolId, feeTypeId);
    revalidatePath("/bendahara");
    return { ok: true, message: "Jenis biaya berhasil dihapus." };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menghapus jenis biaya."),
    };
  }
}

export async function generateInvoicesAction(input: {
  feeTypeId: string;
  scope: "all" | "class";
  classId?: string | null;
  periodMonth?: string | null;
  dueDate?: string | null;
  customAmount?: number | null;
}): Promise<BendaharaActionResult> {
  const ctx = await requireSchoolRole(["treasurer"]);
  try {
    const res = await generateInvoicesForSchool(ctx.schoolId, input);
    revalidatePath("/bendahara");

    if (res.totalTargetStudents === 0) {
      return {
        ok: false,
        message: "Tidak ada siswa aktif pada target yang dipilih.",
      };
    }

    if (res.createdCount === 0) {
      return {
        ok: true,
        message: `Seluruh ${res.skippedDuplicateCount} siswa sudah memiliki tagihan ${res.feeTypeName} untuk periode tersebut (tidak ada duplikat dibuat).`,
      };
    }

    return {
      ok: true,
      message: `Berhasil membuat ${res.createdCount} tagihan ${res.feeTypeName}.${
        res.skippedDuplicateCount > 0
          ? ` ${res.skippedDuplicateCount} tagihan duplikat dilewati otomatis.`
          : ""
      }`,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal membuat tagihan massal."),
    };
  }
}

export async function recordPaymentAction(input: {
  invoiceId: string;
  amount: number;
  paymentMethod: "cash" | "transfer";
  paidAt?: string;
  notes?: string | null;
}): Promise<BendaharaActionResult> {
  const ctx = await requireSchoolRole(["treasurer"]);
  try {
    const res = await recordManualPaymentService(
      ctx.schoolId,
      ctx.userId,
      input
    );
    revalidatePath("/bendahara");
    return {
      ok: true,
      message:
        res.nextStatus === "paid"
          ? "Pembayaran tercatat. Status tagihan kini Lunas."
          : "Pembayaran cicilan tercatat. Status tagihan kini Cicilan.",
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal mencatat pembayaran."),
    };
  }
}

export async function voidInvoiceAction(
  invoiceId: string
): Promise<BendaharaActionResult> {
  const ctx = await requireSchoolRole(["treasurer"]);
  try {
    await voidInvoiceService(ctx.schoolId, { invoiceId });
    revalidatePath("/bendahara");
    return {
      ok: true,
      message: "Tagihan berhasil dibatalkan (Void) dan terkunci.",
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal membatalkan tagihan."),
    };
  }
}

export async function createPaymentLinkAction(
  invoiceId: string
): Promise<PaymentLinkActionResult> {
  const ctx = await requireSchoolRole(["treasurer"]);
  try {
    const tx = await createInvoicePaymentLinkForSchool(
      ctx.schoolId,
      ctx.userId,
      { invoiceId }
    );
    revalidatePath("/bendahara");
    return {
      ok: true,
      message: "Link pembayaran siap digunakan.",
      paymentUrl: tx.paymentUrl ?? undefined,
      externalId: tx.externalId,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal membuat link pembayaran."),
    };
  }
}

export async function simulateSandboxWebhookAction(input: {
  externalId: string;
  status: "paid" | "failed" | "expired";
}): Promise<SimulateWebhookActionResult> {
  const ctx = await requireSchoolRole(["treasurer"]);
  if (!isPaymentSimulationAllowed()) {
    return {
      ok: false,
      message: "Konfirmasi pembayaran manual gateway dinonaktifkan pada mode production.",
    };
  }
  try {
    const parsedStatus = z.enum(["paid", "failed", "expired"]).parse(input.status);
    const tx = await getSandboxPaymentSimulationDetail(
      ctx.schoolId,
      input.externalId
    );
    if (!tx) {
      return {
        ok: false,
        message: "Transaksi pembayaran tidak ditemukan.",
      };
    }

    const rawBody = JSON.stringify({
      externalId: tx.externalId,
      status: parsedStatus,
      amount: tx.amount,
      paidAt: new Date().toISOString(),
    });

    const signature = signMockPaymentWebhook(
      rawBody,
      getSandboxWebhookSecret()
    );

    const outcome = await processPaymentWebhook({
      rawBody,
      signature,
    });

    revalidatePath("/bendahara");
    revalidatePath(`/bendahara/pembayaran/simulasi/${tx.externalId}`);

    const label =
      outcome.status === "paid"
        ? "Bayar Berhasil"
        : outcome.status === "failed"
          ? "Gagal"
          : "Kedaluwarsa";

    return {
      ok: true,
      idempotentReplay: outcome.idempotentReplay,
      status: outcome.status,
      message: outcome.idempotentReplay
        ? `Status pembayaran '${label}' sudah tercatat sebelumnya. Pembayaran tidak digandakan.`
        : `Status pembayaran '${label}' berhasil dikonfirmasi dan tercatat.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal memproses konfirmasi pembayaran."),
    };
  }
}
