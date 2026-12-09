import {
  type BillingCycle,
  type InvoiceStatus,
  type PaymentMethod,
} from "@prisma/client";
import { z } from "zod";
import { rawPrisma } from "./prisma";

const uuidSchema = z.string().uuid("ID tidak valid.");

/** Menghitung transisi status tagihan (murni, dipakai bersama antara DB & unit test). */
export function computeNextInvoiceState(params: {
  amount: number;
  paidAmount: number;
  paymentAmount: number;
}): { nextPaidAmount: number; nextStatus: InvoiceStatus } {
  const nextPaidAmount = params.paidAmount + params.paymentAmount;
  const nextStatus: InvoiceStatus =
    nextPaidAmount >= params.amount ? "paid" : "partial";
  return { nextPaidAmount, nextStatus };
}

/** Format YYYYMM periode untuk prefiks nomor invoice. */
function formatPeriodCode(periodMonth: Date | null): string {
  if (!periodMonth) return "NON";
  const y = periodMonth.getUTCFullYear();
  const m = String(periodMonth.getUTCMonth() + 1).padStart(2, "0");
  return `${y}${m}`;
}

export interface GenerateInvoicesInput {
  feeTypeId: string;
  scope: "all" | "class";
  classId?: string | null;
  periodMonth: Date | null;
  dueDate: Date | null;
  customAmount?: number | null;
}

/**
 * Membuat tagihan massal secara idempoten dalam satu `prisma.$transaction`.
 * Siswa yang sudah memiliki tagihan untuk jenis biaya & periode yang sama otomatis dilewati.
 */
export async function generateInvoicesBatchForSchool(
  rawSchoolId: string,
  input: GenerateInvoicesInput
): Promise<{
  createdCount: number;
  skippedDuplicateCount: number;
  totalTargetStudents: number;
  feeTypeName: string;
  billingCycle: BillingCycle;
}> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const feeTypeId = uuidSchema.parse(input.feeTypeId);
  const classId = input.classId ? uuidSchema.parse(input.classId) : null;

  return rawPrisma.$transaction(async (tx) => {
    const feeType = await tx.feeType.findFirst({
      where: { id: feeTypeId, schoolId },
      select: { id: true, name: true, defaultAmount: true, billingCycle: true },
    });

    if (!feeType) {
      throw new Error("Jenis biaya tidak ditemukan pada sekolah ini.");
    }

    if (feeType.billingCycle === "monthly" && !input.periodMonth) {
      throw new Error("Tagihan bulanan wajib memilih bulan periode tagihan.");
    }

    const normalizedPeriodMonth =
      feeType.billingCycle === "monthly" ? input.periodMonth : null;

    if (input.scope === "class") {
      if (!classId) {
        throw new Error("Pilih kelas terlebih dahulu.");
      }
      const cls = await tx.class.findFirst({
        where: { id: classId, schoolId },
        select: { id: true },
      });
      if (!cls) {
        throw new Error("Kelas tujuan tidak ditemukan pada sekolah ini.");
      }
    }

    const targetStudents = await tx.student.findMany({
      where: {
        schoolId,
        status: "active",
        ...(input.scope === "class" && classId ? { classId } : {}),
      },
      orderBy: { nis: "asc" },
      select: { id: true, nis: true },
    });

    if (targetStudents.length === 0) {
      return {
        createdCount: 0,
        skippedDuplicateCount: 0,
        totalTargetStudents: 0,
        feeTypeName: feeType.name,
        billingCycle: feeType.billingCycle,
      };
    }

    const existingInvoices = await tx.invoice.findMany({
      where: {
        schoolId,
        feeTypeId: feeType.id,
        studentId: { in: targetStudents.map((s) => s.id) },
        periodMonth: normalizedPeriodMonth,
      },
      select: { studentId: true },
    });

    const existingStudentIds = new Set(
      existingInvoices.map((inv) => inv.studentId)
    );
    const studentsToBill = targetStudents.filter(
      (s) => !existingStudentIds.has(s.id)
    );

    if (studentsToBill.length === 0) {
      return {
        createdCount: 0,
        skippedDuplicateCount: targetStudents.length,
        totalTargetStudents: targetStudents.length,
        feeTypeName: feeType.name,
        billingCycle: feeType.billingCycle,
      };
    }

    const amount =
      input.customAmount && input.customAmount > 0
        ? input.customAmount
        : feeType.defaultAmount;

    const periodCode = formatPeriodCode(normalizedPeriodMonth);
    const prefix = `INV-${periodCode}-`;
    const latestWithPrefix = await tx.invoice.findFirst({
      where: { schoolId, invoiceNumber: { startsWith: prefix } },
      orderBy: { invoiceNumber: "desc" },
      select: { invoiceNumber: true },
    });

    let nextSeq = 1;
    if (latestWithPrefix) {
      const tail = latestWithPrefix.invoiceNumber.slice(prefix.length);
      const parsed = Number.parseInt(tail, 10);
      if (Number.isFinite(parsed) && parsed >= 1) {
        nextSeq = parsed + 1;
      }
    }

    // Cek juga kemungkinan bentrok nomor invoice jika sudah ada format kustom
    const candidateNumbers = studentsToBill.map(
      (_, idx) => `${prefix}${String(nextSeq + idx).padStart(4, "0")}`
    );

    const existingNumbers = await tx.invoice.findMany({
      where: { schoolId, invoiceNumber: { in: candidateNumbers } },
      select: { invoiceNumber: true },
    });
    const usedNumbers = new Set(existingNumbers.map((x) => x.invoiceNumber));

    const invoiceRows = studentsToBill.map((student) => {
      let invNo = `${prefix}${String(nextSeq).padStart(4, "0")}`;
      while (usedNumbers.has(invNo)) {
        nextSeq += 1;
        invNo = `${prefix}${String(nextSeq).padStart(4, "0")}`;
      }
      usedNumbers.add(invNo);
      nextSeq += 1;

      return {
        schoolId,
        studentId: student.id,
        feeTypeId: feeType.id,
        invoiceNumber: invNo,
        periodMonth: normalizedPeriodMonth,
        amount,
        paidAmount: 0,
        dueDate: input.dueDate,
        status: "unpaid" as InvoiceStatus,
      };
    });

    const created = await tx.invoice.createMany({ data: invoiceRows });

    return {
      createdCount: created.count,
      skippedDuplicateCount: existingStudentIds.size,
      totalTargetStudents: targetStudents.length,
      feeTypeName: feeType.name,
      billingCycle: feeType.billingCycle,
    };
  });
}

export interface RecordManualPaymentInput {
  invoiceId: string;
  amount: number;
  paymentMethod: Exclude<PaymentMethod, "gateway">;
  paidAt: Date;
  notes: string | null;
}

/**
 * Mencatat pembayaran manual tunai/transfer secara atomik (`CLAUDE.md` 3.5).
 * Mencegah overpayment, pembayaran pada invoice `void`/`paid`, dan double submit konkurensi.
 */
export async function recordManualPaymentForSchool(
  rawSchoolId: string,
  rawActorUserId: string,
  input: RecordManualPaymentInput
): Promise<{
  paymentId: string;
  invoiceId: string;
  nextPaidAmount: number;
  nextStatus: InvoiceStatus;
}> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const actorUserId = uuidSchema.parse(rawActorUserId);
  const invoiceId = uuidSchema.parse(input.invoiceId);

  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Nominal pembayaran harus berupa bilangan bulat positif.");
  }

  return rawPrisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, schoolId },
      select: {
        id: true,
        amount: true,
        paidAmount: true,
        status: true,
      },
    });

    if (!invoice) {
      throw new Error("Tagihan tidak ditemukan pada sekolah ini.");
    }

    if (invoice.status === "void") {
      throw new Error(
        "Tagihan yang sudah dibatalkan (Void) terkunci dan tidak dapat dibayar."
      );
    }

    if (invoice.status === "paid" || invoice.paidAmount >= invoice.amount) {
      throw new Error("Tagihan ini sudah berstatus Lunas.");
    }

    const remaining = invoice.amount - invoice.paidAmount;
    if (input.amount > remaining) {
      throw new Error(
        `Nominal pembayaran (${input.amount}) melebihi sisa tagihan (${remaining}).`
      );
    }

    const { nextPaidAmount, nextStatus } = computeNextInvoiceState({
      amount: invoice.amount,
      paidAmount: invoice.paidAmount,
      paymentAmount: input.amount,
    });

    // Conditional update mencegah race condition double-submit konkurensi
    const updatedInvoice = await tx.invoice.updateMany({
      where: {
        id: invoice.id,
        schoolId,
        paidAmount: invoice.paidAmount,
        status: { in: ["unpaid", "partial"] },
      },
      data: {
        paidAmount: nextPaidAmount,
        status: nextStatus,
      },
    });

    if (updatedInvoice.count === 0) {
      throw new Error(
        "Status tagihan berubah saat memproses pembayaran. Muat ulang data lalu coba lagi."
      );
    }

    const payment = await tx.payment.create({
      data: {
        schoolId,
        invoiceId: invoice.id,
        amount: input.amount,
        paymentMethod: input.paymentMethod,
        source: "manual",
        paidAt: input.paidAt,
        recordedBy: actorUserId,
        notes: input.notes,
      },
      select: { id: true },
    });

    return {
      paymentId: payment.id,
      invoiceId: invoice.id,
      nextPaidAmount,
      nextStatus,
    };
  });
}

/**
 * Membatalkan tagihan yang belum memiliki pembayaran (`status = 'void'`).
 */
export async function voidInvoiceForSchool(
  rawSchoolId: string,
  rawInvoiceId: string
): Promise<{ invoiceId: string; status: InvoiceStatus }> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const invoiceId = uuidSchema.parse(rawInvoiceId);

  return rawPrisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, schoolId },
      select: { id: true, status: true, paidAmount: true },
    });

    if (!invoice) {
      throw new Error("Tagihan tidak ditemukan pada sekolah ini.");
    }

    if (invoice.status === "void") {
      throw new Error("Tagihan ini sudah berstatus Dibatalkan (Void).");
    }

    if (invoice.status === "paid" || invoice.paidAmount > 0) {
      throw new Error(
        "Tagihan yang sudah dibayar sebagian atau lunas tidak dapat dibatalkan."
      );
    }

    const updated = await tx.invoice.updateMany({
      where: {
        id: invoice.id,
        schoolId,
        status: "unpaid",
        paidAmount: 0,
      },
      data: { status: "void" },
    });

    if (updated.count === 0) {
      throw new Error("Tagihan tidak dapat dibatalkan karena statusnya berubah.");
    }

    await tx.paymentTransaction.updateMany({
      where: {
        schoolId,
        invoiceId: invoice.id,
        status: "pending",
      },
      data: { status: "expired" },
    });

    return { invoiceId: invoice.id, status: "void" };
  });
}
