import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import { ForbiddenError, type TenantContext } from "@/lib/auth/tenant";
import {
  generateFinanceReportCsv,
  generateFinanceReportXlsx,
} from "./export";
import {
  ensureFinanceReadContext,
  ensureFinanceWriteContext,
  type BendaharaDashboardData,
} from "./index";
import {
  calculatePaymentTransition,
  feeTypeUpsertSchema,
  generateInvoicesSchema,
  recordPaymentSchema,
} from "./schemas";

function makeContext(role: TenantContext["role"]): TenantContext {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    authUserId: "00000000-0000-4000-8000-000000000002",
    name: `Pengguna ${role}`,
    email: `${role}@sekolah-demo.id`,
    role,
    schoolId:
      role === "super_admin" ? null : "00000000-0000-4000-8000-000000000010",
    schoolName: role === "super_admin" ? null : "SMP Demo",
    subscriptionStatus: role === "super_admin" ? null : "active",
  };
}

describe("Unit Test Keuangan Bendahara (Zod, State Machine, RBAC, Ekspor)", () => {
  it("memvalidasi skema Zod jenis biaya, generate tagihan, dan catat pembayaran", () => {
    assert.equal(
      feeTypeUpsertSchema.safeParse({
        name: "SPP Bulanan",
        defaultAmount: 500,
        billingCycle: "monthly",
      }).success,
      false,
      "Nominal di bawah Rp 1.000 harus ditolak"
    );

    const validFee = feeTypeUpsertSchema.parse({
      name: "SPP Bulanan",
      defaultAmount: 350000,
      billingCycle: "monthly",
    });
    assert.equal(validFee.defaultAmount, 350000);

    assert.equal(
      generateInvoicesSchema.safeParse({
        feeTypeId: "11111111-1111-4111-8111-111111111111",
        scope: "class",
        classId: null,
        periodMonth: "2026-12",
      }).success,
      false,
      "Scope class tanpa classId harus ditolak"
    );

    assert.equal(
      recordPaymentSchema.safeParse({
        invoiceId: "11111111-1111-4111-8111-111111111111",
        amount: 0,
        paymentMethod: "cash",
      }).success,
      false,
      "Nominal pembayaran <= 0 harus ditolak"
    );
  });

  it("menghitung transisi UNPAID -> PARTIAL -> PAID serta menolak overpayment dan VOID", () => {
    const partial = calculatePaymentTransition({
      amount: 350000,
      paidAmount: 0,
      status: "unpaid",
      paymentAmount: 150000,
    });
    assert.equal(partial.nextPaidAmount, 150000);
    assert.equal(partial.remainingAfter, 200000);
    assert.equal(partial.nextStatus, "partial");

    const paid = calculatePaymentTransition({
      amount: 350000,
      paidAmount: 150000,
      status: "partial",
      paymentAmount: 200000,
    });
    assert.equal(paid.nextPaidAmount, 350000);
    assert.equal(paid.remainingAfter, 0);
    assert.equal(paid.nextStatus, "paid");

    assert.throws(
      () =>
        calculatePaymentTransition({
          amount: 350000,
          paidAmount: 150000,
          status: "partial",
          paymentAmount: 200001,
        }),
      /melebihi sisa tagihan/
    );

    assert.throws(
      () =>
        calculatePaymentTransition({
          amount: 350000,
          paidAmount: 0,
          status: "void",
          paymentAmount: 100000,
        }),
      /Dibatalkan \(Void\)/
    );

    assert.throws(
      () =>
        calculatePaymentTransition({
          amount: 350000,
          paidAmount: 350000,
          status: "paid",
          paymentAmount: 10000,
        }),
      /sudah lunas/
    );
  });

  it("menegakkan RBAC keuangan (mutasi khusus treasurer, baca treasurer/school_admin)", () => {
    for (const blocked of ["super_admin", "school_admin", "teacher"] as const) {
      assert.throws(
        () => ensureFinanceWriteContext(makeContext(blocked)),
        ForbiddenError,
        `Role ${blocked} harus ditolak untuk mutasi keuangan`
      );
    }

    const writer = ensureFinanceWriteContext(makeContext("treasurer"));
    assert.equal(writer.role, "treasurer");

    assert.throws(
      () => ensureFinanceReadContext(makeContext("teacher")),
      ForbiddenError
    );
    assert.equal(
      ensureFinanceReadContext(makeContext("school_admin")).role,
      "school_admin"
    );
  });

  it("menghasilkan ekspor laporan keuangan .xlsx dan .csv yang valid", async () => {
    const sampleData: BendaharaDashboardData = {
      schoolName: "SMP Harapan Nusantara",
      onlinePaymentEnabled: true,
      classes: [{ id: "c1", name: "7A", academicYearName: "2026/2027", activeStudentCount: 1 }],
      activeStudentCount: 1,
      feeTypes: [{ id: "f1", name: "SPP Bulanan", defaultAmount: 350000, billingCycle: "monthly", invoiceCount: 1 }],
      invoices: [
        {
          id: "inv1",
          invoiceNumber: "INV-202612-0001",
          studentId: "s1",
          studentNis: "2026001",
          studentName: "Ahmad Fauzan",
          classId: "c1",
          className: "7A",
          feeTypeId: "f1",
          feeTypeName: "SPP Bulanan",
          periodMonth: "2026-12",
          dueDate: "2026-12-10",
          amount: 350000,
          paidAmount: 150000,
          status: "partial",
          createdAt: "2026-12-01T00:00:00.000Z",
          latestTransaction: null,
        },
      ],
      payments: [
        {
          id: "p1",
          invoiceId: "inv1",
          invoiceNumber: "INV-202612-0001",
          studentName: "Ahmad Fauzan",
          studentNis: "2026001",
          className: "7A",
          feeTypeName: "SPP Bulanan",
          amount: 150000,
          paymentMethod: "cash",
          source: "manual",
          paidAt: "2026-12-05T05:00:00.000Z",
          recorderName: "Bendahara Demo",
          notes: "Cicilan pertama",
        },
      ],
    };

    const xlsxBytes = await generateFinanceReportXlsx(sampleData);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      xlsxBytes.buffer.slice(
        xlsxBytes.byteOffset,
        xlsxBytes.byteOffset + xlsxBytes.byteLength
      ) as ArrayBuffer
    );
    assert.equal(wb.worksheets.length, 2);
    assert.equal(wb.worksheets[0].name, "Tagihan & Tunggakan");
    assert.equal(wb.worksheets[1].name, "Riwayat Pembayaran");

    const csv = generateFinanceReportCsv(sampleData);
    assert.ok(csv.includes("INV-202612-0001"));
    assert.ok(csv.includes("Ahmad Fauzan"));
    assert.ok(csv.includes("Cicilan"));
  });

  it("menetralkan payload formula Excel (=, +, -, @) pada ekspor keuangan .xlsx dan .csv", async () => {
    const formulaData: BendaharaDashboardData = {
      schoolName: "SMP Uji",
      onlinePaymentEnabled: false,
      classes: [],
      activeStudentCount: 1,
      feeTypes: [],
      invoices: [
        {
          id: "inv1",
          invoiceNumber: "INV-001",
          studentId: "s1",
          studentNis: "2026001",
          studentName: "=CMD|' /C calc'!A0",
          classId: "c1",
          className: "+SUM(1,2)",
          feeTypeId: "f1",
          feeTypeName: "@SUM(1,1)",
          periodMonth: null,
          dueDate: null,
          amount: 100000,
          paidAmount: 0,
          status: "unpaid",
          createdAt: "2026-12-01T00:00:00.000Z",
          latestTransaction: null,
        },
      ],
      payments: [
        {
          id: "p1",
          invoiceId: "inv1",
          invoiceNumber: "INV-001",
          studentName: "=1+1",
          studentNis: "2026001",
          className: "7A",
          feeTypeName: "SPP",
          amount: 50000,
          paymentMethod: "cash",
          source: "manual",
          paidAt: "2026-12-05T05:00:00.000Z",
          recorderName: "Bendahara",
          notes: "-1+1",
        },
      ],
    };

    const csv = generateFinanceReportCsv(formulaData);
    assert.ok(csv.includes("'=CMD"));
    assert.ok(csv.includes("'+SUM(1,2)"));
    assert.ok(csv.includes("'@SUM(1,1)"));
    assert.ok(csv.includes(",-,")); // Placeholder "-" tunggal tetap dipertahankan

    const xlsxBytes = await generateFinanceReportXlsx(formulaData);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      xlsxBytes.buffer.slice(
        xlsxBytes.byteOffset,
        xlsxBytes.byteOffset + xlsxBytes.byteLength
      ) as ArrayBuffer
    );
    assert.equal(wb.worksheets[0].getRow(2).getCell(3).value, "'=CMD|' /C calc'!A0");
    assert.equal(wb.worksheets[1].getRow(2).getCell(10).value, "'-1+1");
  });
});
