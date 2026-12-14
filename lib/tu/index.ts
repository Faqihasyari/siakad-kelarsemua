import { createSupabaseAdminClient } from "@/lib/auth/supabase";
import { db, getSchoolAccessInfo } from "@/lib/db";
import {
  createSchoolStaffProfile,
  importStudentsAtomicForSchool,
  isUserEmailRegistered,
  listSchoolStaff,
  promoteStudentsBatchForSchool,
  setActiveAcademicYearForSchool,
  updateSchoolStaffProfile,
  verifyTeacherInSchool,
} from "@/lib/db/tu";
import { normalizeWaNumber } from "@/lib/integrations/whatsapp/utils";
import {
  parseStudentImportBuffer,
  validateStudentImportRows,
  type ImportValidationResult,
  type RawImportStudentRow,
} from "./excel-import";
import {
  academicYearCreateSchema,
  checkStudentQuota,
  classUpsertSchema,
  promoteStudentsSchema,
  staffCreateSchema,
  staffUpdateSchema,
  studentUpsertSchema,
  subjectUpsertSchema,
} from "./schemas";

export interface TuWorkspaceData {
  quota: {
    maxStudents: number;
    activeStudents: number;
  };
  academicYears: Array<{
    id: string;
    name: string;
    isActive: boolean;
    classCount: number;
  }>;
  classes: Array<{
    id: string;
    name: string;
    academicYearId: string;
    academicYearName: string;
    academicYearActive: boolean;
    homeroomTeacherId: string | null;
    homeroomTeacherName: string | null;
    studentCount: number;
  }>;
  subjects: Array<{
    id: string;
    name: string;
    code: string | null;
  }>;
  staff: Array<{
    id: string;
    name: string;
    email: string;
    role: "school_admin" | "treasurer" | "teacher";
    isActive: boolean;
    createdAt: string;
  }>;
  students: Array<{
    id: string;
    nis: string;
    fullName: string;
    classId: string;
    className: string;
    academicYearId: string;
    parentName: string | null;
    parentWaNumber: string | null;
    status: "active" | "graduated" | "inactive";
  }>;
}

/**
 * Memuat seluruh master data sekolah terisolasi (`schoolId` dari sesi server).
 */
export async function getTuWorkspaceData(
  schoolId: string
): Promise<TuWorkspaceData> {
  const tenantDb = db.forTenant(schoolId);

  const [schoolInfo, academicYears, classes, subjects, staff, students] =
    await Promise.all([
      getSchoolAccessInfo(schoolId),
      tenantDb.academicYear.findMany({
        orderBy: [{ isActive: "desc" }, { name: "desc" }],
        select: {
          id: true,
          name: true,
          isActive: true,
          _count: { select: { classes: true } },
        },
      }),
      tenantDb.class.findMany({
        orderBy: [{ academicYear: { isActive: "desc" } }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          academicYearId: true,
          homeroomTeacherId: true,
          academicYear: { select: { name: true, isActive: true } },
          homeroomTeacher: { select: { name: true } },
          _count: { select: { students: true } },
        },
      }),
      tenantDb.subject.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      }),
      listSchoolStaff(schoolId),
      tenantDb.student.findMany({
        orderBy: [{ status: "asc" }, { fullName: "asc" }],
        select: {
          id: true,
          nis: true,
          fullName: true,
          classId: true,
          parentName: true,
          parentWaNumber: true,
          status: true,
          class: { select: { name: true, academicYearId: true } },
        },
      }),
    ]);

  const activeStudents = students.filter((s) => s.status === "active").length;

  return {
    quota: {
      maxStudents: schoolInfo?.maxStudents ?? 500,
      activeStudents,
    },
    academicYears: academicYears.map((y) => ({
      id: y.id,
      name: y.name,
      isActive: y.isActive,
      classCount: y._count.classes,
    })),
    classes: classes.map((c) => ({
      id: c.id,
      name: c.name,
      academicYearId: c.academicYearId,
      academicYearName: c.academicYear.name,
      academicYearActive: c.academicYear.isActive,
      homeroomTeacherId: c.homeroomTeacherId,
      homeroomTeacherName: c.homeroomTeacher?.name ?? null,
      studentCount: c._count.students,
    })),
    subjects,
    staff: staff
      .filter(
        (u): u is typeof u & { role: "school_admin" | "treasurer" | "teacher" } =>
          u.role !== "super_admin"
      )
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt.toISOString(),
      })),
    students: students.map((s) => ({
      id: s.id,
      nis: s.nis,
      fullName: s.fullName,
      classId: s.classId,
      className: s.class.name,
      academicYearId: s.class.academicYearId,
      parentName: s.parentName,
      parentWaNumber: s.parentWaNumber,
      status: s.status,
    })),
  };
}

// =============================================================================
// Tahun Ajaran & Kelas (TASKS 3.1)
// =============================================================================

export async function createAcademicYearForSchool(
  schoolId: string,
  rawInput: unknown
) {
  const input = academicYearCreateSchema.parse(rawInput);
  const tenantDb = db.forTenant(schoolId);

  const duplicate = await tenantDb.academicYear.findFirst({
    where: { name: input.name },
    select: { id: true },
  });
  if (duplicate) {
    throw new Error(`Tahun ajaran '${input.name}' sudah terdaftar.`);
  }

  const existingCount = await tenantDb.academicYear.count();
  const created = await tenantDb.academicYear.create({
    data: {
      schoolId,
      name: input.name,
      isActive: false,
    },
    select: { id: true, name: true, isActive: true },
  });

  if (input.isActive || existingCount === 0) {
    return setActiveAcademicYearForSchool(schoolId, created.id);
  }

  return created;
}

export async function activateAcademicYearForSchool(
  schoolId: string,
  academicYearId: string
) {
  return setActiveAcademicYearForSchool(schoolId, academicYearId);
}

export async function deleteAcademicYearForSchool(
  schoolId: string,
  academicYearId: string
) {
  const tenantDb = db.forTenant(schoolId);
  const year = await tenantDb.academicYear.findFirst({
    where: { id: academicYearId },
    select: { id: true, isActive: true, _count: { select: { classes: true } } },
  });

  if (!year) {
    throw new Error("Tahun ajaran tidak ditemukan pada sekolah ini.");
  }
  if (year.isActive) {
    throw new Error("Tahun ajaran yang sedang aktif tidak boleh dihapus.");
  }
  if (year._count.classes > 0) {
    throw new Error("Tahun ajaran masih memiliki daftar kelas.");
  }

  await tenantDb.academicYear.deleteMany({
    where: { id: academicYearId },
  });
}

export async function upsertClassForSchool(schoolId: string, rawInput: unknown) {
  const input = classUpsertSchema.parse(rawInput);
  const tenantDb = db.forTenant(schoolId);

  const year = await tenantDb.academicYear.findFirst({
    where: { id: input.academicYearId },
    select: { id: true },
  });
  if (!year) {
    throw new Error("Tahun ajaran tidak ditemukan pada sekolah ini.");
  }

  if (input.homeroomTeacherId) {
    const validTeacher = await verifyTeacherInSchool(
      schoolId,
      input.homeroomTeacherId
    );
    if (!validTeacher) {
      throw new Error(
        "Wali kelas harus merupakan guru aktif dari sekolah ini."
      );
    }
  }

  const duplicate = await tenantDb.class.findFirst({
    where: {
      academicYearId: input.academicYearId,
      name: input.name,
      ...(input.id ? { NOT: { id: input.id } } : {}),
    },
    select: { id: true },
  });

  if (duplicate) {
    throw new Error(
      `Kelas '${input.name}' sudah ada pada tahun ajaran yang dipilih.`
    );
  }

  if (input.id) {
    const existing = await tenantDb.class.findFirst({
      where: { id: input.id },
      select: { id: true },
    });
    if (!existing) {
      throw new Error("Kelas tidak ditemukan pada sekolah ini.");
    }

    await tenantDb.class.updateMany({
      where: { id: input.id },
      data: {
        name: input.name,
        academicYearId: input.academicYearId,
        homeroomTeacherId: input.homeroomTeacherId,
      },
    });
    return { id: input.id, name: input.name };
  }

  return tenantDb.class.create({
    data: {
      schoolId,
      name: input.name,
      academicYearId: input.academicYearId,
      homeroomTeacherId: input.homeroomTeacherId,
    },
    select: { id: true, name: true },
  });
}

export async function deleteClassForSchool(schoolId: string, classId: string) {
  const tenantDb = db.forTenant(schoolId);
  const target = await tenantDb.class.findFirst({
    where: { id: classId },
    select: { id: true, _count: { select: { students: true } } },
  });
  if (!target) {
    throw new Error("Kelas tidak ditemukan pada sekolah ini.");
  }
  if (target._count.students > 0) {
    throw new Error(
      "Kelas masih memiliki siswa terdaftar. Pindahkan atau luluskan siswa terlebih dahulu."
    );
  }

  await tenantDb.class.deleteMany({ where: { id: classId } });
}

// =============================================================================
// Mata Pelajaran (TASKS 3.3)
// =============================================================================

export async function upsertSubjectForSchool(
  schoolId: string,
  rawInput: unknown
) {
  const input = subjectUpsertSchema.parse(rawInput);
  const tenantDb = db.forTenant(schoolId);

  const duplicate = await tenantDb.subject.findFirst({
    where: {
      name: input.name,
      ...(input.id ? { NOT: { id: input.id } } : {}),
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new Error(`Mata pelajaran '${input.name}' sudah terdaftar.`);
  }

  if (input.id) {
    const existing = await tenantDb.subject.findFirst({
      where: { id: input.id },
      select: { id: true },
    });
    if (!existing) {
      throw new Error("Mata pelajaran tidak ditemukan pada sekolah ini.");
    }
    await tenantDb.subject.updateMany({
      where: { id: input.id },
      data: { name: input.name, code: input.code },
    });
    return { id: input.id, name: input.name, code: input.code };
  }

  return tenantDb.subject.create({
    data: { schoolId, name: input.name, code: input.code },
    select: { id: true, name: true, code: true },
  });
}

export async function deleteSubjectForSchool(
  schoolId: string,
  subjectId: string
) {
  const tenantDb = db.forTenant(schoolId);
  const target = await tenantDb.subject.findFirst({
    where: { id: subjectId },
    select: { id: true, _count: { select: { grades: true } } },
  });
  if (!target) {
    throw new Error("Mata pelajaran tidak ditemukan pada sekolah ini.");
  }
  if (target._count.grades > 0) {
    throw new Error(
      "Mata pelajaran sudah digunakan pada data nilai siswa sehingga tidak dapat dihapus."
    );
  }

  await tenantDb.subject.deleteMany({ where: { id: subjectId } });
}

// =============================================================================
// Staf & Guru Sekolah (TASKS 3.2)
// =============================================================================

export async function createStaffForSchool(schoolId: string, rawInput: unknown) {
  const input = staffCreateSchema.parse(rawInput);

  if (await isUserEmailRegistered(input.email)) {
    throw new Error(`Email '${input.email}' sudah terdaftar di sistem.`);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data: authCreated, error: authErr } =
    await supabaseAdmin.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      app_metadata: {
        role: input.role,
        school_id: schoolId,
      },
      user_metadata: {
        name: input.name,
      },
    });

  if (authErr || !authCreated.user) {
    throw new Error(
      `Gagal membuat akun Supabase Auth: ${authErr?.message ?? "Unknown error"}`
    );
  }

  try {
    return await createSchoolStaffProfile(schoolId, {
      authUserId: authCreated.user.id,
      name: input.name,
      email: input.email,
      role: input.role,
    });
  } catch (err) {
    await supabaseAdmin.auth.admin.deleteUser(authCreated.user.id).catch(() => {});
    throw err;
  }
}

export async function updateStaffForSchool(
  schoolId: string,
  actorUserId: string,
  rawInput: unknown
) {
  const input = staffUpdateSchema.parse(rawInput);
  const updated = await updateSchoolStaffProfile(
    schoolId,
    input.userId,
    actorUserId,
    {
      name: input.name,
      role: input.role,
      isActive: input.isActive,
    }
  );

  // Sinkronkan app_metadata.role dan status blokir Auth agar proxy.ts & sesi selaras.
  const supabaseAdmin = createSupabaseAdminClient();
  await supabaseAdmin.auth.admin
    .updateUserById(updated.authUserId, {
      app_metadata: {
        role: updated.role,
        school_id: schoolId,
      },
      ban_duration: updated.isActive ? "none" : "876000h",
    })
    .catch(() => {});

  return {
    id: updated.id,
    name: updated.name,
    email: updated.email,
    role: updated.role,
    isActive: updated.isActive,
    createdAt: updated.createdAt,
  };
}

// =============================================================================
// Data Siswa & Kuota (TASKS 3.4)
// =============================================================================

export async function upsertStudentForSchool(
  schoolId: string,
  rawInput: unknown
) {
  const input = studentUpsertSchema.parse(rawInput);
  const tenantDb = db.forTenant(schoolId);

  let normalizedWa: string | null = null;
  if (input.parentWaNumber) {
    normalizedWa = normalizeWaNumber(input.parentWaNumber);
    if (!normalizedWa) {
      throw new Error(
        "Nomor WhatsApp wali murid tidak valid. Gunakan format 08... atau 628..."
      );
    }
  }

  const targetClass = await tenantDb.class.findFirst({
    where: { id: input.classId },
    select: { id: true },
  });
  if (!targetClass) {
    throw new Error("Kelas yang dipilih tidak ditemukan pada sekolah ini.");
  }

  const duplicateNis = await tenantDb.student.findFirst({
    where: {
      nis: input.nis,
      ...(input.id ? { NOT: { id: input.id } } : {}),
    },
    select: { id: true },
  });
  if (duplicateNis) {
    throw new Error(`NIS '${input.nis}' sudah terdaftar di sekolah ini.`);
  }

  if (input.id) {
    const existing = await tenantDb.student.findFirst({
      where: { id: input.id },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new Error("Data siswa tidak ditemukan pada sekolah ini.");
    }

    if (existing.status !== "active" && input.status === "active") {
      const [school, currentActive] = await Promise.all([
        getSchoolAccessInfo(schoolId),
        tenantDb.student.count({ where: { status: "active" } }),
      ]);
      const quota = checkStudentQuota({
        currentActiveCount: currentActive,
        maxStudents: school?.maxStudents ?? 500,
        addingActiveCount: 1,
      });
      if (!quota.allowed) {
        throw new Error(quota.message ?? "Kuota siswa aktif sekolah sudah penuh.");
      }
    }

    await tenantDb.student.updateMany({
      where: { id: input.id },
      data: {
        nis: input.nis,
        fullName: input.fullName,
        classId: input.classId,
        parentName: input.parentName,
        parentWaNumber: normalizedWa,
        status: input.status,
      },
    });
    return { id: input.id, nis: input.nis };
  }

  if (input.status === "active") {
    const [school, currentActive] = await Promise.all([
      getSchoolAccessInfo(schoolId),
      tenantDb.student.count({ where: { status: "active" } }),
    ]);
    const quota = checkStudentQuota({
      currentActiveCount: currentActive,
      maxStudents: school?.maxStudents ?? 500,
      addingActiveCount: 1,
    });
    if (!quota.allowed) {
      throw new Error(quota.message ?? "Kuota siswa aktif sekolah sudah penuh.");
    }
  }

  return tenantDb.student.create({
    data: {
      schoolId,
      nis: input.nis,
      fullName: input.fullName,
      classId: input.classId,
      parentName: input.parentName,
      parentWaNumber: normalizedWa,
      status: input.status,
    },
    select: { id: true, nis: true },
  });
}

export async function deleteStudentForSchool(
  schoolId: string,
  studentId: string
) {
  const tenantDb = db.forTenant(schoolId);
  const existing = await tenantDb.student.findFirst({
    where: { id: studentId },
    select: {
      id: true,
      _count: { select: { invoices: true, attendances: true, grades: true } },
    },
  });

  if (!existing) {
    throw new Error("Data siswa tidak ditemukan pada sekolah ini.");
  }

  if (
    existing._count.invoices > 0 ||
    existing._count.attendances > 0 ||
    existing._count.grades > 0
  ) {
    throw new Error(
      "Siswa sudah memiliki riwayat tagihan, absensi, atau nilai. Ubah status menjadi 'Nonaktif' atau 'Lulus' alih-alih menghapus."
    );
  }

  await tenantDb.student.deleteMany({ where: { id: studentId } });
}

// =============================================================================
// Import Excel/CSV & Kenaikan Kelas Massal (TASKS 3.5 & 3.6)
// =============================================================================

async function loadValidationContext(schoolId: string) {
  const tenantDb = db.forTenant(schoolId);

  const [school, classes, existingStudents] = await Promise.all([
    getSchoolAccessInfo(schoolId),
    tenantDb.class.findMany({
      orderBy: [{ academicYear: { isActive: "desc" } }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    tenantDb.student.findMany({
      select: { nis: true, status: true },
    }),
  ]);

  const classMapByName = new Map<string, { id: string; name: string }>();
  for (const cls of classes) {
    const key = cls.name.trim().toLowerCase();
    if (!classMapByName.has(key)) {
      classMapByName.set(key, { id: cls.id, name: cls.name });
    }
  }

  const existingNisSet = new Set(
    existingStudents.map((s) => s.nis.trim().toLowerCase())
  );
  const currentActiveCount = existingStudents.filter(
    (s) => s.status === "active"
  ).length;

  return {
    existingNisSet,
    classMapByName,
    currentActiveCount,
    maxStudents: school?.maxStudents ?? 500,
  };
}

export async function previewStudentImportFileForSchool(
  schoolId: string,
  fileName: string,
  buffer: ArrayBuffer
): Promise<ImportValidationResult> {
  const rawRows = await parseStudentImportBuffer(fileName, buffer);
  const ctx = await loadValidationContext(schoolId);
  return validateStudentImportRows(rawRows, ctx);
}

export async function revalidateStudentImportRowsForSchool(
  schoolId: string,
  rawRows: RawImportStudentRow[]
): Promise<ImportValidationResult> {
  const ctx = await loadValidationContext(schoolId);
  return validateStudentImportRows(rawRows, ctx);
}

export async function commitStudentImportRowsForSchool(
  schoolId: string,
  rawRows: RawImportStudentRow[]
) {
  const ctx = await loadValidationContext(schoolId);
  const validated = validateStudentImportRows(rawRows, ctx);

  if (validated.validCount === 0) {
    throw new Error("Tidak ada baris valid yang dapat disimpan.");
  }
  if (validated.quotaExceeded) {
    throw new Error(validated.quotaMessage ?? "Kuota siswa aktif sekolah terlampaui.");
  }

  const validRows = validated.rows.filter(
    (r): r is typeof r & { classId: string } =>
      r.status === "valid" && Boolean(r.classId)
  );

  const inserted = await importStudentsAtomicForSchool(
    schoolId,
    validRows.map((row) => ({
      nis: row.nis,
      fullName: row.fullName,
      classId: row.classId,
      parentName: row.parentName || null,
      parentWaNumber: row.normalizedWaNumber,
      status: "active",
    }))
  );

  return {
    insertedCount: inserted.insertedCount,
    skippedErrorCount: validated.errorCount,
  };
}

export async function promoteStudentsForSchool(
  schoolId: string,
  rawInput: unknown
) {
  const input = promoteStudentsSchema.parse(rawInput);
  return promoteStudentsBatchForSchool(schoolId, {
    sourceClassId: input.sourceClassId,
    targetClassId: input.targetClassId ?? undefined,
    studentIds: input.studentIds,
    mode: input.mode,
  });
}
