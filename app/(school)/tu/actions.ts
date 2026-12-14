"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSchoolRole } from "@/lib/auth";
import {
  activateAcademicYearForSchool,
  commitStudentImportRowsForSchool,
  createAcademicYearForSchool,
  createStaffForSchool,
  deleteAcademicYearForSchool,
  deleteClassForSchool,
  deleteStudentForSchool,
  deleteSubjectForSchool,
  previewStudentImportFileForSchool,
  promoteStudentsForSchool,
  revalidateStudentImportRowsForSchool,
  updateStaffForSchool,
  upsertClassForSchool,
  upsertStudentForSchool,
  upsertSubjectForSchool,
} from "@/lib/tu";
import {
  isAllowedImportFileMeta,
  type ImportValidationResult,
} from "@/lib/tu/excel-import";
import { importRowsBatchSchema } from "@/lib/tu/schemas";

export interface TuActionResult {
  ok: boolean;
  message: string;
}

export interface TuImportPreviewResult {
  ok: boolean;
  message: string;
  preview: ImportValidationResult | null;
}

function getFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message ?? "Input tidak valid.";
  }
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}

// =============================================================================
// Tahun Ajaran
// =============================================================================

export async function createAcademicYearAction(input: {
  name: string;
  isActive?: boolean;
}): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await createAcademicYearForSchool(ctx.schoolId, input);
    revalidatePath("/tu");
    return { ok: true, message: "Tahun ajaran berhasil ditambahkan." };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menambah tahun ajaran."),
    };
  }
}

export async function activateAcademicYearAction(
  academicYearId: string
): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    const active = await activateAcademicYearForSchool(
      ctx.schoolId,
      academicYearId
    );
    revalidatePath("/tu");
    return {
      ok: true,
      message: `Tahun ajaran ${active.name} sekarang aktif.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal mengaktifkan tahun ajaran."),
    };
  }
}

export async function deleteAcademicYearAction(
  academicYearId: string
): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await deleteAcademicYearForSchool(ctx.schoolId, academicYearId);
    revalidatePath("/tu");
    return { ok: true, message: "Tahun ajaran berhasil dihapus." };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menghapus tahun ajaran."),
    };
  }
}

// =============================================================================
// Kelas & Kenaikan Kelas Massal
// =============================================================================

export async function upsertClassAction(input: {
  id?: string;
  academicYearId: string;
  name: string;
  homeroomTeacherId?: string | null;
}): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await upsertClassForSchool(ctx.schoolId, input);
    revalidatePath("/tu");
    return {
      ok: true,
      message: input.id
        ? "Data kelas berhasil diperbarui."
        : "Kelas baru berhasil ditambahkan.",
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menyimpan data kelas."),
    };
  }
}

export async function deleteClassAction(classId: string): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await deleteClassForSchool(ctx.schoolId, classId);
    revalidatePath("/tu");
    return { ok: true, message: "Kelas berhasil dihapus." };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menghapus kelas."),
    };
  }
}

export async function promoteStudentsAction(input: {
  sourceClassId: string;
  targetClassId?: string | null;
  studentIds: string[];
  mode: "promote" | "graduate";
}): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    const result = await promoteStudentsForSchool(ctx.schoolId, input);
    revalidatePath("/tu");
    return {
      ok: true,
      message:
        input.mode === "graduate"
          ? `${result.updatedCount} siswa berhasil ditandai lulus.`
          : `${result.updatedCount} siswa berhasil dipindahkan ke kelas tujuan.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal memproses kenaikan kelas massal."),
    };
  }
}

// =============================================================================
// Mata Pelajaran
// =============================================================================

export async function upsertSubjectAction(input: {
  id?: string;
  name: string;
  code?: string | null;
}): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await upsertSubjectForSchool(ctx.schoolId, input);
    revalidatePath("/tu");
    return {
      ok: true,
      message: input.id
        ? "Mata pelajaran berhasil diperbarui."
        : "Mata pelajaran berhasil ditambahkan.",
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menyimpan mata pelajaran."),
    };
  }
}

export async function deleteSubjectAction(
  subjectId: string
): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await deleteSubjectForSchool(ctx.schoolId, subjectId);
    revalidatePath("/tu");
    return { ok: true, message: "Mata pelajaran berhasil dihapus." };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menghapus mata pelajaran."),
    };
  }
}

// =============================================================================
// Staf & Guru
// =============================================================================

export async function createStaffAction(input: {
  name: string;
  email: string;
  role: "teacher" | "treasurer" | "school_admin";
  password: string;
}): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    const created = await createStaffForSchool(ctx.schoolId, input);
    revalidatePath("/tu");
    return {
      ok: true,
      message: `Akun ${created.name} (${created.email}) berhasil dibuat.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal membuat akun staf baru."),
    };
  }
}

export async function updateStaffAction(input: {
  userId: string;
  name: string;
  role: "teacher" | "treasurer" | "school_admin";
  isActive: boolean;
}): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await updateStaffForSchool(ctx.schoolId, ctx.userId, input);
    revalidatePath("/tu");
    return { ok: true, message: "Data akun staf berhasil diperbarui." };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal memperbarui akun staf."),
    };
  }
}

// =============================================================================
// Data Siswa & Import Excel/CSV
// =============================================================================

export async function upsertStudentAction(input: {
  id?: string;
  nis: string;
  fullName: string;
  classId: string;
  parentName?: string | null;
  parentWaNumber?: string | null;
  status: "active" | "graduated" | "inactive";
}): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await upsertStudentForSchool(ctx.schoolId, input);
    revalidatePath("/tu");
    return {
      ok: true,
      message: input.id
        ? "Data siswa berhasil diperbarui."
        : "Siswa baru berhasil ditambahkan.",
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menyimpan data siswa."),
    };
  }
}

export async function deleteStudentAction(
  studentId: string
): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    await deleteStudentForSchool(ctx.schoolId, studentId);
    revalidatePath("/tu");
    return { ok: true, message: "Data siswa berhasil dihapus." };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menghapus data siswa."),
    };
  }
}

export async function previewStudentImportAction(
  formData: FormData
): Promise<TuImportPreviewResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return {
        ok: false,
        message: "Pilih file Excel (.xlsx) atau CSV (.csv) terlebih dahulu.",
        preview: null,
      };
    }

    if (file.size > 5 * 1024 * 1024) {
      return {
        ok: false,
        message: "Ukuran file maksimal 5 MB.",
        preview: null,
      };
    }

    if (!isAllowedImportFileMeta(file.name, file.type)) {
      return {
        ok: false,
        message: "Tipe file tidak valid. Unggah file Excel (.xlsx) atau CSV (.csv).",
        preview: null,
      };
    }

    const buffer = await file.arrayBuffer();
    const preview = await previewStudentImportFileForSchool(
      ctx.schoolId,
      file.name,
      buffer
    );

    return {
      ok: true,
      message: `Berhasil membaca ${preview.rows.length} baris dari ${file.name}.`,
      preview,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal membaca file import siswa."),
      preview: null,
    };
  }
}

export async function revalidateStudentImportAction(
  rowsInput: unknown
): Promise<TuImportPreviewResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    const parsed = importRowsBatchSchema.parse(rowsInput);
    const preview = await revalidateStudentImportRowsForSchool(
      ctx.schoolId,
      parsed
    );
    return {
      ok: true,
      message: `Validasi diperbarui (${preview.validCount} valid, ${preview.errorCount} perlu perbaikan).`,
      preview,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal memvalidasi ulang baris import."),
      preview: null,
    };
  }
}

export async function commitStudentImportAction(
  rowsInput: unknown
): Promise<TuActionResult> {
  const ctx = await requireSchoolRole(["school_admin"]);
  try {
    const parsed = importRowsBatchSchema.parse(rowsInput);
    const res = await commitStudentImportRowsForSchool(ctx.schoolId, parsed);
    revalidatePath("/tu");
    return {
      ok: true,
      message: `${res.insertedCount} siswa berhasil diimport.${
        res.skippedErrorCount > 0
          ? ` ${res.skippedErrorCount} baris error dilewati.`
          : ""
      }`,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menyimpan batch import siswa."),
    };
  }
}
