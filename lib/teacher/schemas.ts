import { z } from "zod";
import { maskWaNumber, normalizeWaNumber } from "@/lib/integrations/whatsapp/utils";

export const attendanceStatusSchema = z.enum([
  "present",
  "sick",
  "permit",
  "absent",
]);

export const assessmentTypeSchema = z.enum(["assignment", "quiz", "exam"]);

export const isoDateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.");

export const saveAttendanceBatchSchema = z.object({
  classId: z.string().uuid("Pilih kelas terlebih dahulu."),
  date: isoDateStringSchema,
  records: z
    .array(
      z.object({
        studentId: z.string().uuid("ID siswa tidak valid."),
        status: attendanceStatusSchema,
        notes: z
          .string()
          .trim()
          .max(200, "Catatan maksimal 200 karakter.")
          .optional()
          .nullable()
          .transform((v) => (v && v.length > 0 ? v : null)),
      })
    )
    .min(1, "Minimal satu siswa harus dikirim untuk disimpan."),
});

export const saveGradesBatchSchema = z
  .object({
    classId: z.string().uuid("Pilih kelas terlebih dahulu."),
    subjectId: z.string().uuid("Pilih mata pelajaran terlebih dahulu."),
    assessmentType: assessmentTypeSchema,
    title: z
      .string()
      .trim()
      .min(2, "Judul penilaian minimal 2 karakter.")
      .max(100, "Judul penilaian maksimal 100 karakter."),
    maxScore: z.coerce
      .number()
      .min(1, "Nilai maksimum minimal 1.")
      .max(100, "Nilai maksimum tidak boleh melebihi 100.")
      .default(100),
    semester: z.coerce
      .number()
      .int("Semester harus 1 atau 2.")
      .refine((v): v is 1 | 2 => v === 1 || v === 2, {
        message: "Semester harus bernilai 1 atau 2.",
      }),
    assessedAt: isoDateStringSchema,
    records: z
      .array(
        z.object({
          studentId: z.string().uuid("ID siswa tidak valid."),
          score: z.coerce
            .number()
            .min(0, "Nilai tidak boleh kurang dari 0.")
            .max(100, "Nilai tidak boleh melebihi 100."),
          notes: z
            .string()
            .trim()
            .max(200, "Catatan maksimal 200 karakter.")
            .optional()
            .nullable()
            .transform((v) => (v && v.length > 0 ? v : null)),
        })
      )
      .min(1, "Minimal satu nilai siswa harus diisi."),
  })
  .superRefine((val, ctx) => {
    val.records.forEach((rec, idx) => {
      if (rec.score > val.maxScore) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Nilai (${rec.score}) melebihi nilai maksimum (${val.maxScore}).`,
          path: ["records", idx, "score"],
        });
      }
    });
  });

export const dispatchTeacherWaBatchSchema = z.object({
  messageType: z.enum(["attendance", "grades"]),
  classId: z.string().uuid("ID kelas tidak valid."),
  referenceDate: isoDateStringSchema.optional().nullable(),
  preferFallbackWaMe: z.boolean().default(false),
  recipients: z
    .array(
      z.object({
        studentId: z.string().uuid("ID siswa tidak valid."),
        messageBody: z
          .string()
          .trim()
          .min(5, "Isi pesan WA minimal 5 karakter.")
          .max(1500, "Isi pesan WA maksimal 1.500 karakter."),
      })
    )
    .min(1, "Pilih minimal satu siswa penerima laporan WA."),
});

export const ATTENDANCE_LABEL_ID: Record<
  z.infer<typeof attendanceStatusSchema>,
  string
> = {
  present: "Hadir",
  sick: "Sakit",
  permit: "Izin",
  absent: "Alpa (Tanpa Keterangan)",
};

export const ASSESSMENT_LABEL_ID: Record<
  z.infer<typeof assessmentTypeSchema>,
  string
> = {
  assignment: "Tugas",
  quiz: "Ulangan",
  exam: "Ujian",
};

/** Tanggal hari ini (`YYYY-MM-DD`) pada zona waktu bisnis `Asia/Jakarta`. */
export function getJakartaTodayDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function formatIndonesianDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(utcDate);
}

/** Membentuk templat pesan WhatsApp Laporan Absensi (Bahasa Indonesia). */
export function formatAttendanceWaMessage(params: {
  parentName?: string | null;
  studentName: string;
  className: string;
  dateStr: string;
  status: z.infer<typeof attendanceStatusSchema>;
  notes?: string | null;
  schoolName: string;
}): string {
  const wali = params.parentName?.trim() || "Wali Murid";
  const dateLabel = formatIndonesianDateLabel(params.dateStr);
  const statusLabel = ATTENDANCE_LABEL_ID[params.status];
  const noteLine = params.notes?.trim()
    ? `\nCatatan: ${params.notes.trim()}`
    : "";

  return [
    `Yth. Bapak/Ibu ${wali},`,
    "",
    `Laporan kehadiran ananda ${params.studentName} (Kelas ${params.className})`,
    `Tanggal: ${dateLabel}`,
    `Status: ${statusLabel}${noteLine}`,
    "",
    "Terima kasih atas perhatian Bapak/Ibu.",
    params.schoolName,
  ].join("\n");
}

/** Membentuk templat pesan WhatsApp Laporan Nilai Siswa (Bahasa Indonesia). */
export function formatGradesWaMessage(params: {
  parentName?: string | null;
  studentName: string;
  className: string;
  periodLabel: string;
  items: Array<{
    subjectName: string;
    title: string;
    assessmentType: z.infer<typeof assessmentTypeSchema>;
    score: number;
    maxScore: number;
  }>;
  schoolName: string;
}): string {
  const wali = params.parentName?.trim() || "Wali Murid";
  const lines = params.items.map(
    (item) =>
      `- ${item.subjectName} (${ASSESSMENT_LABEL_ID[item.assessmentType]} - ${item.title}): ${item.score}/${item.maxScore}`
  );

  return [
    `Yth. Bapak/Ibu ${wali},`,
    "",
    `Laporan nilai ananda ${params.studentName} (Kelas ${params.className})`,
    `Periode: ${params.periodLabel}`,
    "",
    ...lines,
    "",
    "Terima kasih atas pendampingan belajar di rumah.",
    params.schoolName,
  ].join("\n");
}

export interface PreparedWaRecipient {
  studentId: string;
  studentName: string;
  hasValidWa: boolean;
  maskedWa: string;
  duplicateWarning: boolean;
  defaultSelected: boolean;
  messageBody: string;
}

/**
 * Menyaring siswa penerima laporan WA, memasking nomor WA, dan menandai peringatan duplikat.
 */
export function prepareWaRecipientsPreview(params: {
  students: Array<{
    id: string;
    fullName: string;
    parentWaNumber?: string | null;
    hasValidWa?: boolean;
    maskedWa?: string;
    isAbsentOrNotPresent?: boolean;
    messageBody: string;
  }>;
  duplicateStudentIds: Set<string>;
  preferNonPresentDefault?: boolean;
}): PreparedWaRecipient[] {
  return params.students.map((student) => {
    const normalized = student.parentWaNumber
      ? normalizeWaNumber(student.parentWaNumber)
      : null;
    const hasValidWa =
      student.hasValidWa !== undefined ? student.hasValidWa : Boolean(normalized);
    const duplicateWarning = params.duplicateStudentIds.has(student.id);
    const defaultSelected =
      hasValidWa &&
      !duplicateWarning &&
      (params.preferNonPresentDefault
        ? Boolean(student.isAbsentOrNotPresent)
        : true);

    return {
      studentId: student.id,
      studentName: student.fullName,
      hasValidWa,
      maskedWa: hasValidWa
        ? (student.maskedWa ?? maskWaNumber(normalized))
        : "-",
      duplicateWarning,
      defaultSelected,
      messageBody: student.messageBody,
    };
  });
}
