import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import {
  generateStudentTemplateCsv,
  generateStudentTemplateXlsx,
  parseStudentImportBuffer,
  validateStudentImportRows,
} from "./excel-import";
import { checkStudentQuota } from "./schemas";

describe("Unit Test Admin TU: Kuota & Import Excel/CSV", () => {
  it("menegakkan batas kuota max_students dengan akurat", () => {
    const allowed = checkStudentQuota({
      currentActiveCount: 48,
      maxStudents: 50,
      addingActiveCount: 2,
    });
    assert.equal(allowed.allowed, true);
    assert.equal(allowed.remaining, 2);
    assert.equal(allowed.message, null);

    const exceeded = checkStudentQuota({
      currentActiveCount: 48,
      maxStudents: 50,
      addingActiveCount: 3,
    });
    assert.equal(exceeded.allowed, false);
    assert.equal(exceeded.projected, 51);
    assert.ok(exceeded.message?.includes("50"));
  });

  it("mem-parse templat .xlsx dan .csv lalu memvalidasi baris valid vs error (duplikat NIS, WA salah, kelas tidak ada)", async () => {
    const xlsxBytes = await generateStudentTemplateXlsx(["7A", "7B"]);
    const xlsxBuffer = xlsxBytes.buffer.slice(
      xlsxBytes.byteOffset,
      xlsxBytes.byteOffset + xlsxBytes.byteLength
    ) as ArrayBuffer;
    const parsedFromTemplate = await parseStudentImportBuffer(
      "template.xlsx",
      xlsxBuffer
    );
    assert.equal(parsedFromTemplate.length, 2);
    assert.equal(parsedFromTemplate[0].className, "7A");

    const csvText = generateStudentTemplateCsv(["7A", "7B"]);
    const csvBuffer = new TextEncoder().encode(csvText).buffer as ArrayBuffer;
    const parsedFromCsv = await parseStudentImportBuffer("siswa.csv", csvBuffer);
    assert.equal(parsedFromCsv.length, 2);
    assert.equal(parsedFromCsv[1].className, "7B");

    // Uji file Excel kustom berisi kombinasi baris valid, WA kosong, NIS duplikat, WA salah, kelas salah
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Siswa");
    ws.addRow(["nis", "full_name", "class_name", "parent_name", "parent_wa_number"]);
    ws.addRow(["2026101", "Budi Santoso", "7A", "Pak Santoso", "0812-3456-7890"]);
    ws.addRow(["2026102", "Siti Aminah", "7B", "Bu Aminah", ""]); // Valid tanpa WA
    ws.addRow(["2026101", "Duplikat Dalam File", "7A", "Pak X", "081234567891"]);
    ws.addRow(["2026001", "Duplikat DB", "7A", "Pak Y", "081234567892"]);
    ws.addRow(["2026103", "WA Salah", "7A", "Bu Z", "123abc"]);
    ws.addRow(["2026104", "Kelas Tidak Ada", "9Z", "Pak W", "+6281234567893"]);

    const customArrayBuf = await wb.xlsx.writeBuffer();
    const rawRows = await parseStudentImportBuffer(
      "custom.xlsx",
      customArrayBuf as ArrayBuffer
    );

    const validated = validateStudentImportRows(rawRows, {
      existingNisSet: new Set(["2026001"]),
      classMapByName: new Map([
        ["7a", { id: "class-7a-id", name: "7A" }],
        ["7b", { id: "class-7b-id", name: "7B" }],
      ]),
      currentActiveCount: 10,
      maxStudents: 100,
    });

    assert.equal(validated.validCount, 2);
    assert.equal(validated.errorCount, 4);
    assert.equal(validated.quotaExceeded, false);
    assert.equal(validated.rows[0].normalizedWaNumber, "6281234567890");
    assert.equal(validated.rows[1].status, "valid");
    assert.equal(validated.rows[1].normalizedWaNumber, null);
    assert.ok(validated.rows[2].errors.some((e) => e.includes("duplikat")));
    assert.ok(validated.rows[3].errors.some((e) => e.includes("sudah terdaftar")));
    assert.ok(validated.rows[4].errors.some((e) => e.includes("Format nomor WA")));
    assert.ok(validated.rows[5].errors.some((e) => e.includes("tidak ditemukan")));

    // Uji deteksi kuota terlampaui pada hasil validasi
    const quotaValidation = validateStudentImportRows(rawRows.slice(0, 2), {
      existingNisSet: new Set(),
      classMapByName: new Map([
        ["7a", { id: "class-7a-id", name: "7A" }],
        ["7b", { id: "class-7b-id", name: "7B" }],
      ]),
      currentActiveCount: 11,
      maxStudents: 12,
    });
    assert.equal(quotaValidation.validCount, 2);
    assert.equal(quotaValidation.quotaExceeded, true);
  });
});
