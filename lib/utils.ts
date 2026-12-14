import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Menggabungkan kelas Tailwind secara aman tanpa konflik utilitas. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format nominal rupiah bulat (tanpa desimal) sesuai standar id-ID. */
export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Format tanggal ke zona waktu bisnis Asia/Jakarta. */
export function formatTanggalJakarta(date: Date | string): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(value);
}

const SPREADSHEET_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Menetralkan potensi CSV/Excel Formula Injection dengan prefix kutip tunggal,
 * sambil mempertahankan angka murni dan placeholder tunggal "-".
 */
export function sanitizeSpreadsheetCell(
  value: string | number | null | undefined
): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return value;
  if (value !== "-" && SPREADSHEET_FORMULA_PREFIX_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

/** Mengamankan sel CSV dari formula injection dan membungkus karakter khusus RFC 4180. */
export function escapeCsvCell(
  value: string | number | null | undefined
): string {
  const safe = String(sanitizeSpreadsheetCell(value));
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
