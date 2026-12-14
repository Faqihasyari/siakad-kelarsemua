import ExcelJS from "exceljs";
import { normalizeWaNumber } from "@/lib/integrations/whatsapp/utils";
import { escapeCsvCell, sanitizeSpreadsheetCell } from "@/lib/utils";
import { checkStudentQuota } from "./schemas";

export const MAX_IMPORT_DATA_ROWS = 1000;
const MAX_NON_EMPTY_ROWS = MAX_IMPORT_DATA_ROWS + 1;

const XLSX_MIME_TYPES = new Set([
  "",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
  "application/x-zip-compressed",
  "application/octet-stream",
]);

const CSV_MIME_TYPES = new Set([
  "",
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "text/plain",
  "application/octet-stream",
]);

/** Memeriksa kecocokan ekstensi file upload terhadap MIME type dari browser. */
export function isAllowedImportFileMeta(
  fileName: string,
  mimeType: string
): boolean {
  const lowerName = fileName.trim().toLowerCase();
  const normalizedMime = mimeType.trim().toLowerCase().split(";")[0].trim();

  if (lowerName.endsWith(".xlsx")) {
    return XLSX_MIME_TYPES.has(normalizedMime);
  }
  if (lowerName.endsWith(".csv") || lowerName.endsWith(".txt")) {
    return CSV_MIME_TYPES.has(normalizedMime);
  }
  return false;
}

/** Memverifikasi magic bytes ZIP (PK\x03\x04 / PK\x05\x06) sebelum parsing ExcelJS. */
export function assertXlsxMagicBytes(buffer: ArrayBuffer): void {
  const bytes = new Uint8Array(buffer.slice(0, 4));
  const isZip =
    bytes.length === 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06));
  if (!isZip) {
    throw new Error("Isi file tidak sesuai format Excel (.xlsx) yang valid.");
  }
}

export interface RawImportStudentRow {
  rowNumber: number;
  nis: string;
  fullName: string;
  className: string;
  parentName: string;
  parentWaNumber: string;
}

export interface ValidatedImportRow {
  rowNumber: number;
  nis: string;
  fullName: string;
  className: string;
  classId: string | null;
  parentName: string;
  rawWaNumber: string;
  normalizedWaNumber: string | null;
  status: "valid" | "error";
  errors: string[];
}

export interface ImportValidationResult {
  rows: ValidatedImportRow[];
  validCount: number;
  errorCount: number;
  quotaExceeded: boolean;
  quotaMessage: string | null;
}

const HEADER_ALIASES: Record<keyof Omit<RawImportStudentRow, "rowNumber">, string[]> = {
  nis: ["nis", "nomorinduk", "nomorinduksiswa"],
  fullName: ["fullname", "namalengkap", "nama", "namasiswa"],
  className: ["classname", "kelas", "namakelas", "rombel"],
  parentName: ["parentname", "namawali", "wali", "namaorangtua"],
  parentWaNumber: [
    "parentwanumber",
    "nowawali",
    "nomorwa",
    "wawali",
    "whatsapp",
    "nohpwali",
    "teleponwali",
  ],
};

function normalizeHeaderKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function resolveColumnMapping(headers: string[]) {
  const indexMap: Partial<Record<keyof Omit<RawImportStudentRow, "rowNumber">, number>> =
    {};

  headers.forEach((header, idx) => {
    const key = normalizeHeaderKey(header);
    for (const [field, aliases] of Object.entries(HEADER_ALIASES) as Array<
      [keyof Omit<RawImportStudentRow, "rowNumber">, string[]]
    >) {
      if (aliases.includes(key) && indexMap[field] === undefined) {
        indexMap[field] = idx;
      }
    }
  });

  return indexMap;
}

function cellValueToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value).trim();
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof Date) return value.toISOString().slice(0, 10);

  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("").trim();
    }
    if ("result" in value && value.result !== undefined) {
      return cellValueToString(value.result as ExcelJS.CellValue);
    }
  }

  return String(value).trim();
}

/**
 * Mem-parse string CSV (mendukung tanda kutip RFC 4180 dan pemisah `,` atau `;`).
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const cleanText = csvText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = cleanText.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0)
      ? ";"
      : ",";

  const rows: string[][] = [];
  for (const line of lines) {
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    if (cells.some((c) => c.length > 0)) {
      if (rows.length >= MAX_NON_EMPTY_ROWS) {
        throw new Error(
          "Maksimal 1.000 baris per sekali import untuk menjaga stabilitas."
        );
      }
      rows.push(cells);
    }
  }

  return rows;
}

/**
 * Mengekstrak baris mentah dari file `.xlsx` atau `.csv` untuk pratinjau import siswa.
 */
export async function parseStudentImportBuffer(
  fileName: string,
  buffer: ArrayBuffer
): Promise<RawImportStudentRow[]> {
  const lower = fileName.toLowerCase();
  let matrix: string[][] = [];

  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = new TextDecoder("utf-8").decode(buffer);
    matrix = parseCsvMatrix(text);
  } else if (lower.endsWith(".xlsx")) {
    assertXlsxMagicBytes(buffer);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new Error("File Excel tidak memiliki sheet yang dapat dibaca.");
    }

    worksheet.eachRow({ includeEmpty: false }, (row) => {
      const values: string[] = [];
      const colCount = Math.max(row.cellCount, 5);
      for (let col = 1; col <= colCount; col += 1) {
        values.push(cellValueToString(row.getCell(col).value));
      }
      if (values.some((v) => v.length > 0)) {
        if (matrix.length >= MAX_NON_EMPTY_ROWS) {
          throw new Error(
            "Maksimal 1.000 baris per sekali import untuk menjaga stabilitas."
          );
        }
        matrix.push(values);
      }
    });
  } else {
    throw new Error("Format file tidak didukung. Gunakan file .xlsx atau .csv.");
  }

  if (matrix.length < 2) {
    throw new Error(
      "File tidak berisi data siswa. Pastikan baris pertama adalah header kolom dan minimal ada 1 baris data."
    );
  }

  const colMap = resolveColumnMapping(matrix[0]);
  if (
    colMap.nis === undefined ||
    colMap.fullName === undefined ||
    colMap.className === undefined
  ) {
    throw new Error(
      "Header wajib tidak lengkap. Pastikan kolom 'nis', 'full_name' (atau 'nama'), dan 'class_name' (atau 'kelas') tersedia."
    );
  }

  const rows: RawImportStudentRow[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i];
    const nis = row[colMap.nis]?.trim() ?? "";
    const fullName = row[colMap.fullName]?.trim() ?? "";
    const className = row[colMap.className]?.trim() ?? "";
    const parentName =
      colMap.parentName !== undefined ? row[colMap.parentName]?.trim() ?? "" : "";
    const parentWaNumber =
      colMap.parentWaNumber !== undefined
        ? row[colMap.parentWaNumber]?.trim() ?? ""
        : "";

    if (!nis && !fullName && !className && !parentName && !parentWaNumber) {
      continue;
    }

    rows.push({
      rowNumber: i + 1,
      nis,
      fullName,
      className,
      parentName,
      parentWaNumber,
    });
  }

  if (rows.length === 0) {
    throw new Error("Tidak ada baris data siswa yang ditemukan di dalam file.");
  }

  if (rows.length > 1000) {
    throw new Error("Maksimal 1.000 baris per sekali import untuk menjaga stabilitas.");
  }

  return rows;
}

/**
 * Memvalidasi baris import siswa terhadap NIS unik (database + duplikat dalam file),
 * pemetaan nama kelas sekolah aktif, format WA Indonesia (`628...`), serta kuota `max_students`.
 */
export function validateStudentImportRows(
  rawRows: RawImportStudentRow[],
  context: {
    existingNisSet: Set<string>;
    classMapByName: Map<string, { id: string; name: string }>;
    currentActiveCount: number;
    maxStudents: number;
  }
): ImportValidationResult {
  const seenNis = new Set<string>();
  const rows: ValidatedImportRow[] = [];

  for (const row of rawRows) {
    const errors: string[] = [];
    const nis = row.nis.trim();
    const fullName = row.fullName.trim();
    const className = row.className.trim();
    const parentName = row.parentName.trim();
    const rawWa = row.parentWaNumber.trim();

    if (nis.length < 2) {
      errors.push("NIS wajib diisi minimal 2 karakter.");
    } else {
      const nisKey = nis.toLowerCase();
      if (seenNis.has(nisKey)) {
        errors.push(`NIS '${nis}' duplikat di dalam file.`);
      } else {
        seenNis.add(nisKey);
      }

      if (context.existingNisSet.has(nisKey)) {
        errors.push(`NIS '${nis}' sudah terdaftar di sekolah ini.`);
      }
    }

    if (fullName.length < 2) {
      errors.push("Nama siswa minimal 2 karakter.");
    }

    let resolvedClassId: string | null = null;
    let resolvedClassName = className;
    if (!className) {
      errors.push("Nama kelas wajib diisi.");
    } else {
      const matched = context.classMapByName.get(className.toLowerCase());
      if (!matched) {
        errors.push(`Kelas '${className}' tidak ditemukan di sekolah ini.`);
      } else {
        resolvedClassId = matched.id;
        resolvedClassName = matched.name;
      }
    }

    let normalizedWa: string | null = null;
    if (rawWa.length > 0) {
      normalizedWa = normalizeWaNumber(rawWa);
      if (!normalizedWa) {
        errors.push(
          "Format nomor WA tidak valid (gunakan 08... atau 628..., misal 081234567890)."
        );
      }
    }

    rows.push({
      rowNumber: row.rowNumber,
      nis,
      fullName,
      className: resolvedClassName,
      classId: resolvedClassId,
      parentName,
      rawWaNumber: rawWa,
      normalizedWaNumber: normalizedWa,
      status: errors.length === 0 ? "valid" : "error",
      errors,
    });
  }

  const validCount = rows.filter((r) => r.status === "valid").length;
  const errorCount = rows.length - validCount;

  const quota = checkStudentQuota({
    currentActiveCount: context.currentActiveCount,
    maxStudents: context.maxStudents,
    addingActiveCount: validCount,
  });

  return {
    rows,
    validCount,
    errorCount,
    quotaExceeded: !quota.allowed,
    quotaMessage: quota.message,
  };
}

/**
 * Menghasilkan file `.xlsx` templat import siswa siap isi.
 */
export async function generateStudentTemplateXlsx(
  classNames: string[]
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Import Siswa");

  sheet.columns = [
    { header: "nis", key: "nis", width: 16 },
    { header: "full_name", key: "full_name", width: 28 },
    { header: "class_name", key: "class_name", width: 16 },
    { header: "parent_name", key: "parent_name", width: 24 },
    { header: "parent_wa_number", key: "parent_wa_number", width: 22 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };

  const sampleClassA = classNames[0] ?? "7A";
  const sampleClassB = classNames[1] ?? sampleClassA;

  sheet.addRow({
    nis: "2026901",
    full_name: "Ahmad Fauzan (Contoh)",
    class_name: sanitizeSpreadsheetCell(sampleClassA),
    parent_name: "Bapak Hendra",
    parent_wa_number: "081234567890",
  });
  sheet.addRow({
    nis: "2026902",
    full_name: "Siti Aisyah (Contoh)",
    class_name: sanitizeSpreadsheetCell(sampleClassB),
    parent_name: "Ibu Rahma",
    parent_wa_number: "6281398765432",
  });

  // Paksa kolom WA menjadi teks agar Excel tidak memotong angka nol di depan.
  sheet.getColumn("parent_wa_number").numFmt = "@";
  sheet.getColumn("nis").numFmt = "@";

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer);
}

/**
 * Menghasilkan templat CSV UTF-8 dengan BOM agar rapi saat dibuka di Microsoft Excel.
 */
export function generateStudentTemplateCsv(classNames: string[]): string {
  const sampleClassA = escapeCsvCell(classNames[0] ?? "7A");
  const sampleClassB = escapeCsvCell(classNames[1] ?? (classNames[0] ?? "7A"));

  const lines = [
    "nis,full_name,class_name,parent_name,parent_wa_number",
    `2026901,Ahmad Fauzan (Contoh),${sampleClassA},Bapak Hendra,081234567890`,
    `2026902,Siti Aisyah (Contoh),${sampleClassB},Ibu Rahma,6281398765432`,
  ];

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
