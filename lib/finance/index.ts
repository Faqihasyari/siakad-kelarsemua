import { assertSchoolRoleAccess, type TenantContext } from "@/lib/auth/tenant";
import {
  db,
  getSchoolAccessInfo,
  isFeatureEnabled,
} from "@/lib/db";
import {
  generateInvoicesBatchForSchool,
  recordManualPaymentForSchool,
  voidInvoiceForSchool,
} from "@/lib/db/finance";
import { getPaymentGateway } from "@/lib/integrations/payment";
import {
  createPaymentLinkSchema,
  feeTypeUpsertSchema,
  generateInvoicesSchema,
  recordPaymentSchema,
  voidInvoiceSchema,
} from "./schemas";

/** RBAC guard untuk mutasi keuangan: hanya `treasurer` yang diizinkan (`PRD.md`). */
export function ensureFinanceWriteContext(ctx: TenantContext) {
  return assertSchoolRoleAccess(ctx, ["treasurer"]);
}

/** RBAC guard untuk baca/ekspor laporan keuangan: `treasurer` dan `school_admin` (`PRD.md`). */
export function ensureFinanceReadContext(ctx: TenantContext) {
  return assertSchoolRoleAccess(ctx, ["treasurer", "school_admin"]);
}

export interface BendaharaDashboardData {
  schoolName: string;
  onlinePaymentEnabled: boolean;
  classes: Array<{
    id: string;
    name: string;
    academicYearName: string;
    activeStudentCount: number;
  }>;
  activeStudentCount: number;
  feeTypes: Array<{
    id: string;
    name: string;
    defaultAmount: number;
    billingCycle: "monthly" | "one_time";
    invoiceCount: number;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    studentId: string;
    studentNis: string;
    studentName: string;
    classId: string;
    className: string;
    feeTypeId: string;
    feeTypeName: string;
    periodMonth: string | null; // YYYY-MM
    dueDate: string | null; // YYYY-MM-DD
    amount: number;
    paidAmount: number;
    status: "unpaid" | "partial" | "paid" | "void";
    createdAt: string;
    latestTransaction: {
      id: string;
      externalId: string;
      status: "pending" | "paid" | "failed" | "expired";
      paymentUrl: string | null;
      expiresAt: string | null;
      mode: "sandbox" | "production";
    } | null;
  }>;
  payments: Array<{
    id: string;
    invoiceId: string;
    invoiceNumber: string;
    studentName: string;
    studentNis: string;
    className: string;
    feeTypeName: string;
    amount: number;
    paymentMethod: "cash" | "transfer" | "gateway";
    source: "manual" | "gateway";
    paidAt: string;
    recorderName: string;
    notes: string | null;
  }>;
}

function toYearMonth(date: Date | null): string | null {
  if (!date) return null;
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function toIsoDate(date: Date | null): string | null {
  if (!date) return null;
  return date.toISOString().slice(0, 10);
}

/** Memuat seluruh data keuangan sekolah terisolasi `schoolId` (`db.forTenant`). */
export async function getBendaharaDashboardData(
  schoolId: string
): Promise<BendaharaDashboardData> {
  const tenantDb = db.forTenant(schoolId);

  const [schoolInfo, classes, activeStudentCount, feeTypes, invoices, payments] =
    await Promise.all([
      getSchoolAccessInfo(schoolId),
      tenantDb.class.findMany({
        orderBy: [{ academicYear: { isActive: "desc" } }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          academicYear: { select: { name: true } },
          _count: {
            select: {
              students: { where: { status: "active" } },
            },
          },
        },
      }),
      tenantDb.student.count({ where: { status: "active" } }),
      tenantDb.feeType.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          defaultAmount: true,
          billingCycle: true,
          _count: { select: { invoices: true } },
        },
      }),
      tenantDb.invoice.findMany({
        orderBy: [{ periodMonth: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          invoiceNumber: true,
          studentId: true,
          feeTypeId: true,
          periodMonth: true,
          dueDate: true,
          amount: true,
          paidAmount: true,
          status: true,
          createdAt: true,
          student: {
            select: {
              nis: true,
              fullName: true,
              classId: true,
              class: { select: { name: true } },
            },
          },
          feeType: { select: { name: true } },
          paymentTransactions: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              externalId: true,
              status: true,
              paymentUrl: true,
              expiresAt: true,
              mode: true,
            },
          },
        },
      }),
      tenantDb.payment.findMany({
        orderBy: { paidAt: "desc" },
        take: 300,
        select: {
          id: true,
          invoiceId: true,
          amount: true,
          paymentMethod: true,
          source: true,
          paidAt: true,
          notes: true,
          recorder: { select: { name: true } },
          invoice: {
            select: {
              invoiceNumber: true,
              feeType: { select: { name: true } },
              student: {
                select: {
                  nis: true,
                  fullName: true,
                  class: { select: { name: true } },
                },
              },
            },
          },
        },
      }),
    ]);

  return {
    schoolName: schoolInfo?.name ?? "Sekolah Demo",
    onlinePaymentEnabled: Boolean(
      schoolInfo?.featureFlags.online_payment_gateway
    ),
    classes: classes.map((c) => ({
      id: c.id,
      name: c.name,
      academicYearName: c.academicYear.name,
      activeStudentCount: c._count.students,
    })),
    activeStudentCount,
    feeTypes: feeTypes.map((f) => ({
      id: f.id,
      name: f.name,
      defaultAmount: f.defaultAmount,
      billingCycle: f.billingCycle,
      invoiceCount: f._count.invoices,
    })),
    invoices: invoices.map((inv) => {
      const tx = inv.paymentTransactions[0] ?? null;
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        studentId: inv.studentId,
        studentNis: inv.student.nis,
        studentName: inv.student.fullName,
        classId: inv.student.classId,
        className: inv.student.class.name,
        feeTypeId: inv.feeTypeId,
        feeTypeName: inv.feeType.name,
        periodMonth: toYearMonth(inv.periodMonth),
        dueDate: toIsoDate(inv.dueDate),
        amount: inv.amount,
        paidAmount: inv.paidAmount,
        status: inv.status,
        createdAt: inv.createdAt.toISOString(),
        latestTransaction: tx
          ? {
              id: tx.id,
              externalId: tx.externalId,
              status: tx.status,
              paymentUrl: tx.paymentUrl,
              expiresAt: tx.expiresAt?.toISOString() ?? null,
              mode: tx.mode,
            }
          : null,
      };
    }),
    payments: payments.map((p) => ({
      id: p.id,
      invoiceId: p.invoiceId,
      invoiceNumber: p.invoice.invoiceNumber,
      studentName: p.invoice.student.fullName,
      studentNis: p.invoice.student.nis,
      className: p.invoice.student.class.name,
      feeTypeName: p.invoice.feeType.name,
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      source: p.source,
      paidAt: p.paidAt.toISOString(),
      recorderName:
        p.source === "gateway"
          ? "Payment Gateway"
          : (p.recorder?.name ?? "Bendahara"),
      notes: p.notes,
    })),
  };
}

// =============================================================================
// CRUD Jenis Biaya (TASKS 4.1)
// =============================================================================

export async function upsertFeeTypeForSchool(
  schoolId: string,
  rawInput: unknown
) {
  const input = feeTypeUpsertSchema.parse(rawInput);
  const tenantDb = db.forTenant(schoolId);

  const duplicate = await tenantDb.feeType.findFirst({
    where: {
      name: input.name,
      ...(input.id ? { NOT: { id: input.id } } : {}),
    },
    select: { id: true },
  });

  if (duplicate) {
    throw new Error(`Jenis biaya '${input.name}' sudah terdaftar.`);
  }

  if (input.id) {
    const existing = await tenantDb.feeType.findFirst({
      where: { id: input.id },
      select: { id: true },
    });
    if (!existing) {
      throw new Error("Jenis biaya tidak ditemukan pada sekolah ini.");
    }
    await tenantDb.feeType.updateMany({
      where: { id: input.id },
      data: {
        name: input.name,
        defaultAmount: input.defaultAmount,
        billingCycle: input.billingCycle,
      },
    });
    return { id: input.id, name: input.name };
  }

  return tenantDb.feeType.create({
    data: {
      schoolId,
      name: input.name,
      defaultAmount: input.defaultAmount,
      billingCycle: input.billingCycle,
    },
    select: { id: true, name: true },
  });
}

export async function deleteFeeTypeForSchool(
  schoolId: string,
  feeTypeId: string
) {
  const tenantDb = db.forTenant(schoolId);
  const target = await tenantDb.feeType.findFirst({
    where: { id: feeTypeId },
    select: { id: true, _count: { select: { invoices: true } } },
  });

  if (!target) {
    throw new Error("Jenis biaya tidak ditemukan pada sekolah ini.");
  }
  if (target._count.invoices > 0) {
    throw new Error(
      "Jenis biaya sudah dipakai pada tagihan siswa sehingga tidak dapat dihapus."
    );
  }

  await tenantDb.feeType.deleteMany({ where: { id: feeTypeId } });
}

// =============================================================================
// Generate Tagihan Massal & Pembayaran (TASKS 4.2 - 4.4)
// =============================================================================

export async function generateInvoicesForSchool(
  schoolId: string,
  rawInput: unknown
) {
  const input = generateInvoicesSchema.parse(rawInput);

  let periodDate: Date | null = null;
  if (input.periodMonth) {
    const [y, m] = input.periodMonth.split("-").map(Number);
    periodDate = new Date(Date.UTC(y, m - 1, 1));
  }

  let dueDate: Date | null = null;
  if (input.dueDate) {
    const [y, m, d] = input.dueDate.split("-").map(Number);
    dueDate = new Date(Date.UTC(y, m - 1, d));
  }

  return generateInvoicesBatchForSchool(schoolId, {
    feeTypeId: input.feeTypeId,
    scope: input.scope,
    classId: input.classId,
    periodMonth: periodDate,
    dueDate,
    customAmount: input.customAmount ?? null,
  });
}

export async function recordManualPaymentService(
  schoolId: string,
  actorUserId: string,
  rawInput: unknown
) {
  const input = recordPaymentSchema.parse(rawInput);
  const paidAt = input.paidAt
    ? new Date(`${input.paidAt}T12:00:00+07:00`)
    : new Date();

  return recordManualPaymentForSchool(schoolId, actorUserId, {
    invoiceId: input.invoiceId,
    amount: input.amount,
    paymentMethod: input.paymentMethod,
    paidAt,
    notes: input.notes,
  });
}

export async function voidInvoiceService(schoolId: string, rawInput: unknown) {
  const input = voidInvoiceSchema.parse(rawInput);
  return voidInvoiceForSchool(schoolId, input.invoiceId);
}

// =============================================================================
// Payment Gateway Sandbox Link & Halaman Simulasi (TASKS 4.7)
// =============================================================================

export async function createInvoicePaymentLinkForSchool(
  schoolId: string,
  actorUserId: string,
  rawInput: unknown
) {
  const input = createPaymentLinkSchema.parse(rawInput);
  const enabled = await isFeatureEnabled(schoolId, "online_payment_gateway");
  if (!enabled) {
    throw new Error(
      "Modul Payment Gateway belum diaktifkan untuk sekolah ini. Hubungi Super Admin."
    );
  }

  const tenantDb = db.forTenant(schoolId);
  const invoice = await tenantDb.invoice.findFirst({
    where: { id: input.invoiceId },
    select: {
      id: true,
      invoiceNumber: true,
      amount: true,
      paidAmount: true,
      status: true,
      student: { select: { fullName: true } },
      feeType: { select: { name: true } },
    },
  });

  if (!invoice) {
    throw new Error("Tagihan tidak ditemukan pada sekolah ini.");
  }
  if (invoice.status === "void") {
    throw new Error("Tagihan berstatus Dibatalkan (Void) tidak dapat dibayar.");
  }
  if (invoice.status === "paid" || invoice.paidAmount >= invoice.amount) {
    throw new Error("Tagihan ini sudah berstatus Lunas.");
  }

  const remaining = invoice.amount - invoice.paidAmount;

  // Gunakan kembali link pending dengan nominal sama jika masih berlaku
  const existingPending = await tenantDb.paymentTransaction.findFirst({
    where: {
      invoiceId: invoice.id,
      status: "pending",
      amount: remaining,
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      externalId: true,
      paymentUrl: true,
      expiresAt: true,
      mode: true,
      amount: true,
    },
  });

  if (
    existingPending &&
    existingPending.paymentUrl &&
    (!existingPending.expiresAt || existingPending.expiresAt > new Date())
  ) {
    return existingPending;
  }

  const gateway = getPaymentGateway();
  const createdLink = await gateway.createPaymentLink({
    schoolId,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    amount: remaining,
    studentName: invoice.student.fullName,
    description: `${invoice.feeType.name} (${invoice.invoiceNumber})`,
  });

  return tenantDb.paymentTransaction.create({
    data: {
      schoolId,
      invoiceId: invoice.id,
      provider: createdLink.provider,
      mode: createdLink.mode,
      externalId: createdLink.externalId,
      amount: remaining,
      status: "pending",
      paymentUrl: createdLink.paymentUrl,
      expiresAt: createdLink.expiresAt,
      createdBy: actorUserId,
    },
    select: {
      id: true,
      externalId: true,
      paymentUrl: true,
      expiresAt: true,
      mode: true,
      amount: true,
    },
  });
}

export async function getSandboxPaymentSimulationDetail(
  schoolId: string,
  externalId: string
) {
  const tenantDb = db.forTenant(schoolId);
  const tx = await tenantDb.paymentTransaction.findFirst({
    where: { externalId },
    select: {
      id: true,
      externalId: true,
      provider: true,
      mode: true,
      amount: true,
      status: true,
      paymentUrl: true,
      expiresAt: true,
      paidAt: true,
      createdAt: true,
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          amount: true,
          paidAmount: true,
          status: true,
          feeType: { select: { name: true } },
          student: {
            select: {
              nis: true,
              fullName: true,
              class: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  return tx;
}
