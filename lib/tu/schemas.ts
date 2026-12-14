import { z } from "zod";

export const academicYearCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(4, "Nama tahun ajaran minimal 4 karakter, misal 2026/2027.")
    .max(40, "Nama tahun ajaran maksimal 40 karakter."),
  isActive: z.boolean().optional().default(false),
});

export const classUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  academicYearId: z.string().uuid("Pilih tahun ajaran terlebih dahulu."),
  name: z
    .string()
    .trim()
    .min(1, "Nama kelas wajib diisi.")
    .max(40, "Nama kelas maksimal 40 karakter."),
  homeroomTeacherId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const subjectUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  name: z
    .string()
    .trim()
    .min(2, "Nama mata pelajaran minimal 2 karakter.")
    .max(80, "Nama mata pelajaran maksimal 80 karakter."),
  code: z
    .string()
    .trim()
    .max(20, "Kode mapel maksimal 20 karakter.")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v.toUpperCase() : null)),
});

export const staffCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama staf minimal 2 karakter.")
    .max(100, "Nama staf maksimal 100 karakter."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Format email tidak valid."),
  role: z.enum(["teacher", "treasurer", "school_admin"]),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(72, "Kata sandi maksimal 72 karakter."),
});

export const staffUpdateSchema = z.object({
  userId: z.string().uuid("ID staf tidak valid."),
  name: z
    .string()
    .trim()
    .min(2, "Nama staf minimal 2 karakter.")
    .max(100, "Nama staf maksimal 100 karakter."),
  role: z.enum(["teacher", "treasurer", "school_admin"]),
  isActive: z.boolean(),
});

export const studentUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  nis: z
    .string()
    .trim()
    .min(2, "NIS minimal 2 karakter.")
    .max(30, "NIS maksimal 30 karakter."),
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap siswa minimal 2 karakter.")
    .max(120, "Nama lengkap siswa maksimal 120 karakter."),
  classId: z.string().uuid("Pilih kelas siswa terlebih dahulu."),
  parentName: z
    .string()
    .trim()
    .max(100, "Nama wali maksimal 100 karakter.")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  parentWaNumber: z
    .string()
    .trim()
    .max(25, "Nomor WA maksimal 25 karakter.")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  status: z.enum(["active", "graduated", "inactive"]).default("active"),
});

export const importRowInputSchema = z.object({
  rowNumber: z.number().int().min(1).max(10000),
  nis: z.string().trim().max(30, "NIS maksimal 30 karakter."),
  fullName: z.string().trim().max(120, "Nama lengkap siswa maksimal 120 karakter."),
  className: z.string().trim().max(40, "Nama kelas maksimal 40 karakter."),
  parentName: z
    .string()
    .trim()
    .max(100, "Nama wali maksimal 100 karakter.")
    .optional()
    .default(""),
  parentWaNumber: z
    .string()
    .trim()
    .max(25, "Nomor WA maksimal 25 karakter.")
    .optional()
    .default(""),
});

export const importRowsBatchSchema = z
  .array(importRowInputSchema)
  .min(1, "Minimal 1 baris data harus dikirim.")
  .max(1000, "Maksimal 1.000 baris per sekali import.");

export const promoteStudentsSchema = z
  .object({
    sourceClassId: z.string().uuid("Kelas asal tidak valid."),
    targetClassId: z
      .string()
      .uuid("Kelas tujuan tidak valid.")
      .optional()
      .nullable(),
    studentIds: z
      .array(z.string().uuid("ID siswa tidak valid."))
      .min(1, "Pilih minimal satu siswa untuk dinaikkan/diluluskan."),
    mode: z.enum(["promote", "graduate"]),
  })
  .superRefine((val, ctx) => {
    if (val.mode === "promote") {
      if (!val.targetClassId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Pilih kelas tujuan untuk kenaikan kelas.",
          path: ["targetClassId"],
        });
      } else if (val.targetClassId === val.sourceClassId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Kelas tujuan harus berbeda dengan kelas asal.",
          path: ["targetClassId"],
        });
      }
    }
  });

export interface QuotaCheckResult {
  allowed: boolean;
  remaining: number;
  projected: number;
  message: string | null;
}

/**
 * Memeriksa kelayakan penambahan siswa aktif terhadap batas `max_students` sekolah.
 */
export function checkStudentQuota(params: {
  currentActiveCount: number;
  maxStudents: number;
  addingActiveCount: number;
}): QuotaCheckResult {
  const { currentActiveCount, maxStudents, addingActiveCount } = params;
  const projected = currentActiveCount + addingActiveCount;
  const remaining = Math.max(0, maxStudents - currentActiveCount);

  if (projected > maxStudents) {
    return {
      allowed: false,
      remaining,
      projected,
      message: `Kuota siswa aktif penuh (${currentActiveCount}/${maxStudents}). Penambahan ${addingActiveCount} siswa akan melampaui batas paket sekolah.`,
    };
  }

  return {
    allowed: true,
    remaining,
    projected,
    message: null,
  };
}
