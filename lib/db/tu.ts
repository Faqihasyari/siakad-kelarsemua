import { type StudentStatus, type UserRole } from "@prisma/client";
import { z } from "zod";
import { rawPrisma } from "./prisma";

const uuidSchema = z.string().uuid("ID tidak valid.");
const SCHOOL_STAFF_ROLES: readonly Exclude<UserRole, "super_admin">[] = [
  "school_admin",
  "treasurer",
  "teacher",
];

/**
 * Mengaktifkan satu tahun ajaran secara atomik (`DATABASE.md` partial unique index:
 * maksimal satu baris `is_active = true` per `school_id`).
 */
export async function setActiveAcademicYearForSchool(
  rawSchoolId: string,
  rawAcademicYearId: string
) {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const academicYearId = uuidSchema.parse(rawAcademicYearId);

  return rawPrisma.$transaction(async (tx) => {
    const target = await tx.academicYear.findFirst({
      where: { id: academicYearId, schoolId },
      select: { id: true, name: true },
    });

    if (!target) {
      throw new Error("Tahun ajaran tidak ditemukan pada sekolah ini.");
    }

    await tx.academicYear.updateMany({
      where: { schoolId, isActive: true, NOT: { id: academicYearId } },
      data: { isActive: false },
    });

    await tx.academicYear.updateMany({
      where: { id: academicYearId, schoolId },
      data: { isActive: true },
    });

    return { id: target.id, name: target.name, isActive: true };
  });
}

/** Mengambil daftar staf sekolah yang terkunci pada satu `schoolId`. */
export async function listSchoolStaff(rawSchoolId: string) {
  const schoolId = uuidSchema.parse(rawSchoolId);
  return rawPrisma.user.findMany({
    where: {
      schoolId,
      role: { in: [...SCHOOL_STAFF_ROLES] },
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });
}

/** Mengecek apakah email sudah terdaftar di tabel `users` (lintas sistem karena `email` unik). */
export async function isUserEmailRegistered(email: string): Promise<boolean> {
  const found = await rawPrisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true },
  });
  return Boolean(found);
}

/** Memastikan ID guru berada pada `schoolId` yang sama sebelum ditetapkan sebagai wali kelas. */
export async function verifyTeacherInSchool(
  rawSchoolId: string,
  rawTeacherId: string
): Promise<boolean> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const teacherId = uuidSchema.parse(rawTeacherId);

  const found = await rawPrisma.user.findFirst({
    where: {
      id: teacherId,
      schoolId,
      role: "teacher",
      isActive: true,
    },
    select: { id: true },
  });

  return Boolean(found);
}

/** Membuat profil user staf baru pada sekolah tertentu. */
export async function createSchoolStaffProfile(
  rawSchoolId: string,
  input: {
    authUserId: string;
    name: string;
    email: string;
    role: Exclude<UserRole, "super_admin">;
  }
) {
  const schoolId = uuidSchema.parse(rawSchoolId);
  if (!SCHOOL_STAFF_ROLES.includes(input.role)) {
    throw new Error("Role staf tidak diizinkan.");
  }

  return rawPrisma.user.create({
    data: {
      schoolId,
      authUserId: input.authUserId,
      name: input.name,
      email: input.email.trim().toLowerCase(),
      role: input.role,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });
}

/** Memperbarui profil/status staf dalam lingkup `schoolId` yang sama. */
export async function updateSchoolStaffProfile(
  rawSchoolId: string,
  rawUserId: string,
  actorUserId: string,
  input: {
    name: string;
    role: Exclude<UserRole, "super_admin">;
    isActive: boolean;
  }
) {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const userId = uuidSchema.parse(rawUserId);

  if (!SCHOOL_STAFF_ROLES.includes(input.role)) {
    throw new Error("Role staf tidak diizinkan.");
  }

  if (userId === actorUserId && !input.isActive) {
    throw new Error("Anda tidak dapat menonaktifkan akun Anda sendiri.");
  }

  const target = await rawPrisma.user.findFirst({
    where: {
      id: userId,
      schoolId,
      role: { in: [...SCHOOL_STAFF_ROLES] },
    },
    select: { id: true },
  });

  if (!target) {
    throw new Error("Akun staf tidak ditemukan pada sekolah ini.");
  }

  await rawPrisma.user.updateMany({
    where: { id: userId, schoolId },
    data: {
      name: input.name,
      role: input.role,
      isActive: input.isActive,
    },
  });

  return rawPrisma.user.findFirstOrThrow({
    where: { id: userId, schoolId },
    select: {
      id: true,
      authUserId: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });
}

export interface AtomicStudentImportRow {
  nis: string;
  fullName: string;
  classId: string;
  parentName: string | null;
  parentWaNumber: string | null;
  status: StudentStatus;
}

/**
 * Menyimpan batch siswa hasil import Excel/CSV secara atomik dalam satu `prisma.$transaction`
 * sambil memverifikasi kuota `max_students` dan keunikan NIS (`TASKS.md` 3.5).
 */
export async function importStudentsAtomicForSchool(
  rawSchoolId: string,
  rows: AtomicStudentImportRow[]
): Promise<{ insertedCount: number }> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  if (rows.length === 0) {
    throw new Error("Tidak ada baris valid untuk disimpan.");
  }

  return rawPrisma.$transaction(async (tx) => {
    const school = await tx.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { maxStudents: true },
    });

    const currentActiveCount = await tx.student.count({
      where: { schoolId, status: "active" },
    });

    const addingActiveCount = rows.filter((r) => r.status === "active").length;
    if (currentActiveCount + addingActiveCount > school.maxStudents) {
      throw new Error(
        `Kuota siswa penuh: siswa aktif saat ini ${currentActiveCount}, ditambah ${addingActiveCount} akan melebihi batas paket (${school.maxStudents} siswa).`
      );
    }

    const classIds = [...new Set(rows.map((r) => r.classId))];
    const ownedClasses = await tx.class.findMany({
      where: { schoolId, id: { in: classIds } },
      select: { id: true },
    });

    if (ownedClasses.length !== classIds.length) {
      throw new Error("Sebagian kelas tujuan tidak ditemukan pada sekolah ini.");
    }

    const nisList = rows.map((r) => r.nis);
    const existingNis = await tx.student.findMany({
      where: { schoolId, nis: { in: nisList } },
      select: { nis: true },
    });

    if (existingNis.length > 0) {
      const sample = existingNis
        .slice(0, 5)
        .map((s) => s.nis)
        .join(", ");
      throw new Error(`NIS sudah terdaftar di sekolah ini: ${sample}`);
    }

    const created = await tx.student.createMany({
      data: rows.map((row) => ({
        schoolId,
        classId: row.classId,
        nis: row.nis,
        fullName: row.fullName,
        parentName: row.parentName,
        parentWaNumber: row.parentWaNumber,
        status: row.status,
      })),
    });

    return { insertedCount: created.count };
  });
}

/**
 * Memproses kenaikan kelas atau kelulusan massal siswa secara atomik (`TASKS.md` 3.6).
 */
export async function promoteStudentsBatchForSchool(
  rawSchoolId: string,
  input: {
    sourceClassId: string;
    targetClassId?: string;
    studentIds: string[];
    mode: "promote" | "graduate";
  }
): Promise<{ updatedCount: number }> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const sourceClassId = uuidSchema.parse(input.sourceClassId);
  const studentIds = [...new Set(input.studentIds.map((id) => uuidSchema.parse(id)))];

  if (studentIds.length === 0) {
    throw new Error("Pilih minimal satu siswa untuk diproses.");
  }

  return rawPrisma.$transaction(async (tx) => {
    const sourceClass = await tx.class.findFirst({
      where: { id: sourceClassId, schoolId },
      select: { id: true },
    });
    if (!sourceClass) {
      throw new Error("Kelas asal tidak ditemukan pada sekolah ini.");
    }

    if (input.mode === "graduate") {
      const res = await tx.student.updateMany({
        where: {
          schoolId,
          classId: sourceClassId,
          id: { in: studentIds },
          status: "active",
        },
        data: { status: "graduated" },
      });
      return { updatedCount: res.count };
    }

    const targetClassId = uuidSchema.parse(input.targetClassId);
    if (targetClassId === sourceClassId) {
      throw new Error("Kelas tujuan harus berbeda dari kelas asal.");
    }

    const targetClass = await tx.class.findFirst({
      where: { id: targetClassId, schoolId },
      select: { id: true },
    });
    if (!targetClass) {
      throw new Error("Kelas tujuan tidak ditemukan pada sekolah ini.");
    }

    const res = await tx.student.updateMany({
      where: {
        schoolId,
        classId: sourceClassId,
        id: { in: studentIds },
        status: "active",
      },
      data: { classId: targetClassId },
    });

    return { updatedCount: res.count };
  });
}
