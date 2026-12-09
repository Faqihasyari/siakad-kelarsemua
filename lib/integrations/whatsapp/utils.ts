/**
 * Utilitas normalisasi nomor WhatsApp, masking privasi log, dan pembentuk tautan fallback `wa.me`
 * (`PRD.md` bagian 4 & 5, `CLAUDE.md` bagian 3.7, `TASKS.md` 1.9).
 */

const VALID_NORMALIZED_WA_REGEX = /^628\d{7,12}$/;

/**
 * Menormalisasi nomor WhatsApp Indonesia ke format `628xxxxxxxxx` (hanya digit).
 * Mengembalikan `null` jika nomor kosong atau tidak valid.
 *
 * Contoh valid: `08123456789` -> `628123456789`, `+62 812-3456-789` -> `628123456789`.
 */
export function normalizeWaNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Tolak jika masih mengandung huruf setelah pembersihan pemisah standar.
  const withoutSeparators = trimmed.replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(withoutSeparators)) {
    return null;
  }

  let digits = withoutSeparators.replace(/^\+/, "");
  if (digits.startsWith("08")) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith("8")) {
    digits = `62${digits}`;
  }

  if (!VALID_NORMALIZED_WA_REGEX.test(digits)) {
    return null;
  }

  return digits;
}

/**
 * Memasking nomor WA untuk tampilan log/UI (`CLAUDE.md` 3.7), mis. `6281****7801`.
 */
export function maskWaNumber(raw: string | null | undefined): string {
  const normalized = normalizeWaNumber(raw);
  if (!normalized) {
    return "Nomor tidak valid";
  }
  const prefix = normalized.slice(0, 4);
  const suffix = normalized.slice(-4);
  return `${prefix}****${suffix}`;
}

/**
 * Membentuk tautan fallback gratis `https://wa.me/<nomor>?text=<pesan>` (`PRD.md` Modul 6 Jalur B).
 * Menolak nomor yang tidak valid agar tautan tidak rusak.
 */
export function buildWaMeLink(rawNumber: string, message: string): string {
  const normalized = normalizeWaNumber(rawNumber);
  if (!normalized) {
    throw new Error("Nomor WhatsApp wali murid tidak valid.");
  }
  const cleanMessage = message.trim();
  if (!cleanMessage) {
    throw new Error("Isi pesan WhatsApp tidak boleh kosong.");
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(cleanMessage)}`;
}
