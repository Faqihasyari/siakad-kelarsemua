import { z } from "zod";

export const feeTypeUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  name: z
    .string()
    .trim()
    .min(2, "Nama jenis biaya minimal 2 karakter.")
    .max(80, "Nama jenis biaya maksimal 80 karakter."),
  defaultAmount: z.coerce
    .number()
    .int("Nominal harus bilangan bulat Rupiah.")
    .min(1000, "Nominal minimal Rp 1.000.")
    .max(100_000_000, "Nominal maksimal Rp 100.000.000."),
  billingCycle: z.enum(["monthly", "one_time"]),
});

export const generateInvoicesSchema = z
  .object({
    feeTypeId: z.string().uuid("Pilih jenis biaya terlebih dahulu."),
    scope: z.enum(["all", "class"]),
    classId: z
      .string()
      .uuid("ID kelas tidak valid.")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    periodMonth: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}$/, "Format bulan harus YYYY-MM.")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    dueDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format jatuh tempo harus YYYY-MM-DD.")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    customAmount: z.coerce
      .number()
      .int("Nominal harus bilangan bulat.")
      .min(1000, "Nominal minimal Rp 1.000.")
      .max(100_000_000)
      .optional()
      .nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.scope === "class" && !val.classId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Pilih kelas target saat mode per kelas dipilih.",
        path: ["classId"],
      });
    }
  });

export const recordPaymentSchema = z.object({
  invoiceId: z.string().uuid("ID tagihan tidak valid."),
  amount: z.coerce
    .number()
    .int("Nominal pembayaran harus bilangan bulat.")
    .positive("Nominal pembayaran harus lebih dari Rp 0.")
    .max(100_000_000, "Nominal pembayaran melebihi batas sistem."),
  paymentMethod: z.enum(["cash", "transfer"]),
  paidAt: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal bayar harus YYYY-MM-DD.")
    .optional(),
  notes: z
    .string()
    .trim()
    .max(250, "Catatan maksimal 250 karakter.")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const voidInvoiceSchema = z.object({
  invoiceId: z.string().uuid("ID tagihan tidak valid."),
});

export const createPaymentLinkSchema = z.object({
  invoiceId: z.string().uuid("ID tagihan tidak valid."),
});

export interface PaymentTransitionResult {
  nextPaidAmount: number;
  remainingAfter: number;
  nextStatus: "partial" | "paid";
}

/**
 * Memvalidasi kelayakan pembayaran tagihan dan menghitung status lanjutan secara murni.
 */
export function calculatePaymentTransition(params: {
  amount: number;
  paidAmount: number;
  status: "unpaid" | "partial" | "paid" | "void";
  paymentAmount: number;
}): PaymentTransitionResult {
  if (params.status === "void") {
    throw new Error(
      "Tagihan berstatus Dibatalkan (Void) terkunci dan tidak dapat dibayar."
    );
  }
  if (params.status === "paid" || params.paidAmount >= params.amount) {
    throw new Error("Tagihan ini sudah lunas dan tidak menerima pembayaran lagi.");
  }
  if (!Number.isInteger(params.paymentAmount) || params.paymentAmount <= 0) {
    throw new Error("Nominal pembayaran harus bilangan bulat lebih dari 0.");
  }

  const remainingBefore = params.amount - params.paidAmount;
  if (params.paymentAmount > remainingBefore) {
    throw new Error(
      `Nominal pembayaran (${params.paymentAmount}) melebihi sisa tagihan (${remainingBefore}).`
    );
  }

  const nextPaidAmount = params.paidAmount + params.paymentAmount;
  const remainingAfter = Math.max(0, params.amount - nextPaidAmount);
  const nextStatus = nextPaidAmount >= params.amount ? "paid" : "partial";

  return {
    nextPaidAmount,
    remainingAfter,
    nextStatus,
  };
}
