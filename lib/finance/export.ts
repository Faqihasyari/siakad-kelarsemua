import ExcelJS from "exceljs";
import { escapeCsvCell, sanitizeSpreadsheetCell } from "@/lib/utils";
import { type BendaharaDashboardData } from "./index";

const INVOICE_STATUS_ID: Record<
  BendaharaDashboardData["invoices"][number]["status"],
  string
> = {
  unpaid: "Belum Bayar",
  partial: "Cicilan",
  paid: "Lunas",
  void: "Dibatalkan (Void)",
};

const METHOD_ID: Record<"cash" | "transfer" | "gateway", string> = {
  cash: "Tunai",
  transfer: "Transfer Bank",
  gateway: "Payment Gateway",
};

/**
 * Menghasilkan laporan pemasukan & tunggakan berformat `.xlsx` (`TASKS.md` 4.6).
 */
export async function generateFinanceReportXlsx(
  data: BendaharaDashboardData
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SaaS Manajemen Sekolah";

  const invoiceSheet = workbook.addWorksheet("Tagihan & Tunggakan");
  invoiceSheet.columns = [
    { header: "No Invoice", key: "invoiceNumber", width: 20 },
    { header: "NIS", key: "nis", width: 14 },
    { header: "Nama Siswa", key: "studentName", width: 26 },
    { header: "Kelas", key: "className", width: 12 },
    { header: "Jenis Biaya", key: "feeTypeName", width: 22 },
    { header: "Periode", key: "periodMonth", width: 12 },
    { header: "Nominal Tagihan", key: "amount", width: 18 },
    { header: "Sudah Dibayar", key: "paidAmount", width: 18 },
    { header: "Sisa Tagihan", key: "remaining", width: 18 },
    { header: "Status", key: "status", width: 18 },
  ];
  invoiceSheet.getRow(1).font = { bold: true };

  for (const inv of data.invoices) {
    const remaining =
      inv.status === "void" ? 0 : Math.max(0, inv.amount - inv.paidAmount);
    invoiceSheet.addRow({
      invoiceNumber: sanitizeSpreadsheetCell(inv.invoiceNumber),
      nis: sanitizeSpreadsheetCell(inv.studentNis),
      studentName: sanitizeSpreadsheetCell(inv.studentName),
      className: sanitizeSpreadsheetCell(inv.className),
      feeTypeName: sanitizeSpreadsheetCell(inv.feeTypeName),
      periodMonth: sanitizeSpreadsheetCell(inv.periodMonth ?? "-"),
      amount: inv.amount,
      paidAmount: inv.paidAmount,
      remaining,
      status: INVOICE_STATUS_ID[inv.status],
    });
  }

  const paymentSheet = workbook.addWorksheet("Riwayat Pembayaran");
  paymentSheet.columns = [
    { header: "Tanggal Bayar", key: "paidAt", width: 20 },
    { header: "No Invoice", key: "invoiceNumber", width: 20 },
    { header: "NIS", key: "nis", width: 14 },
    { header: "Nama Siswa", key: "studentName", width: 26 },
    { header: "Kelas", key: "className", width: 12 },
    { header: "Jenis Biaya", key: "feeTypeName", width: 22 },
    { header: "Nominal Bayar", key: "amount", width: 18 },
    { header: "Metode", key: "method", width: 18 },
    { header: "Pencatat", key: "recorder", width: 22 },
    { header: "Catatan", key: "notes", width: 28 },
  ];
  paymentSheet.getRow(1).font = { bold: true };

  for (const pay of data.payments) {
    paymentSheet.addRow({
      paidAt: pay.paidAt.slice(0, 10),
      invoiceNumber: sanitizeSpreadsheetCell(pay.invoiceNumber),
      nis: sanitizeSpreadsheetCell(pay.studentNis),
      studentName: sanitizeSpreadsheetCell(pay.studentName),
      className: sanitizeSpreadsheetCell(pay.className),
      feeTypeName: sanitizeSpreadsheetCell(pay.feeTypeName),
      amount: pay.amount,
      method: METHOD_ID[pay.paymentMethod],
      recorder: sanitizeSpreadsheetCell(pay.recorderName),
      notes: sanitizeSpreadsheetCell(pay.notes ?? "-"),
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

/**
 * Menghasilkan laporan ringkas tagihan & tunggakan format CSV UTF-8 dengan BOM.
 */
export function generateFinanceReportCsv(data: BendaharaDashboardData): string {
  const lines = [
    "No Invoice,NIS,Nama Siswa,Kelas,Jenis Biaya,Periode,Nominal,Terbayar,Sisa,Status",
  ];

  for (const inv of data.invoices) {
    const remaining =
      inv.status === "void" ? 0 : Math.max(0, inv.amount - inv.paidAmount);
    lines.push(
      [
        escapeCsvCell(inv.invoiceNumber),
        escapeCsvCell(inv.studentNis),
        escapeCsvCell(inv.studentName),
        escapeCsvCell(inv.className),
        escapeCsvCell(inv.feeTypeName),
        escapeCsvCell(inv.periodMonth ?? "-"),
        inv.amount,
        inv.paidAmount,
        remaining,
        escapeCsvCell(INVOICE_STATUS_ID[inv.status]),
      ].join(",")
    );
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
