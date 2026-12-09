import {
  type AssessmentType,
  type AttendanceStatus,
  type UserRole,
  type WaStatus,
} from "@prisma/client";
import { z } from "zod";
import { ForbiddenError } from "@/lib/auth/tenant";
import { rawPrisma } from "./prisma";

const uuidSchema = z.string().uuid("ID tidak valid.");

/** Mengonversi string tanggal `YYYY-MM-DD` ke objek Date UTC `@db.Date`. */
export function parseDateOnlyUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Memastikan kelas berada di `schoolId` yang sama, dan bila aktor adalah `teacher`,
 * membatasi akses hanya pada kelas yang ia ampu sebagai wali kelas (`PRD.md` bagian 2 & 7).
 */
export async function assertClassAccessForSchoolActor(
  rawSchoolId: string,
  rawActorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  rawClassId: string
) {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const actorUserId = uuidSchema.parse(rawActorUserId);
  const classId = uuidSchema.parse(rawClassId);

  const cls = await rawPrisma.class.findFirst({
    where: { id: classId, schoolId },
    select: {
      id: true,
      name: true,
      academicYearId: true,
      homeroomTeacherId: true,
    },
  });

  if (!cls) {
    throw new Error("Kelas tidak ditemukan pada sekolah ini.");
  }

  if (actorRole === "teacher" && cls.homeroomTeacherId !== actorUserId) {
    throw new ForbiddenError(
      "Guru hanya dapat mengakses kelas yang diampu sebagai wali kelas."
    );
  }

  if (actorRole === "treasurer") {
    throw new ForbiddenError(
      "Bendahara tidak memiliki akses ke modul absensi dan nilai guru."
    );
  }

  return cls;
}

/** Mengambil daftar kelas yang boleh diakses oleh guru (`homeroomTeacherId`) atau Admin TU (semua). */
export async function listAccessibleClassesForTeacher(
  rawSchoolId: string,
  rawActorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">
) {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const actorUserId = uuidSchema.parse(rawActorUserId);

  if (actorRole === "treasurer") {
    throw new ForbiddenError(
      "Bendahara tidak memiliki akses ke modul guru."
    );
  }

  return rawPrisma.class.findMany({
    where: {
      schoolId,
      ...(actorRole === "teacher" ? { homeroomTeacherId: actorUserId } : {}),
    },
    orderBy: [{ academicYear: { isActive: "desc" } }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      academicYearId: true,
      academicYear: { select: { name: true, isActive: true } },
    },
  });
}

export interface SaveAttendanceRecordInput {
  studentId: string;
  status: AttendanceStatus;
  notes: string | null;
}

/**
 * Menyimpan atau memperbarui absensi satu kelas secara batch dan idempoten per tanggal
 * menggunakan composite unique `(school_id, student_id, date)` dalam satu transaksi.
 */
export async function upsertAttendanceBatchForSchool(
  rawSchoolId: string,
  rawActorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  input: {
    classId: string;
    dateStr: string;
    records: SaveAttendanceRecordInput[];
  }
): Promise<{ savedCount: number; className: string }> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const actorUserId = uuidSchema.parse(rawActorUserId);
  const cls = await assertClassAccessForSchoolActor(
    schoolId,
    actorUserId,
    actorRole,
    input.classId
  );

  const date = parseDateOnlyUtc(input.dateStr);
  const studentIds = [...new Set(input.records.map((r) => uuidSchema.parse(r.studentId)))];

  return rawPrisma.$transaction(async (tx) => {
    const ownedStudents = await tx.student.findMany({
      where: {
        schoolId,
        classId: cls.id,
        id: { in: studentIds },
      },
      select: { id: true },
    });

    if (ownedStudents.length !== studentIds.length) {
      throw new Error(
        "Sebagian siswa tidak terdaftar pada kelas atau sekolah ini."
      );
    }

    for (const rec of input.records) {
      await tx.attendance.upsert({
        where: {
          schoolId_studentId_date: {
            schoolId,
            studentId: rec.studentId,
            date,
          },
        },
        update: {
          classId: cls.id,
          status: rec.status,
          notes: rec.notes,
          recordedBy: actorUserId,
        },
        create: {
          schoolId,
          studentId: rec.studentId,
          classId: cls.id,
          date,
          status: rec.status,
          notes: rec.notes,
          recordedBy: actorUserId,
        },
      });
    }

    return { savedCount: input.records.length, className: cls.name };
  });
}

export interface SaveGradeRecordInput {
  studentId: string;
  score: number;
  notes: string | null;
}

/**
 * Menyimpan atau memperbarui nilai siswa satu kelas secara idempoten dalam satu transaksi.
 */
export async function upsertGradesBatchForSchool(
  rawSchoolId: string,
  rawActorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  input: {
    classId: string;
    subjectId: string;
    assessmentType: AssessmentType;
    title: string;
    maxScore: number;
    semester: 1 | 2;
    assessedAtStr: string;
    records: SaveGradeRecordInput[];
  }
): Promise<{ savedCount: number; subjectName: string }> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const actorUserId = uuidSchema.parse(rawActorUserId);
  const subjectId = uuidSchema.parse(input.subjectId);

  const cls = await assertClassAccessForSchoolActor(
    schoolId,
    actorUserId,
    actorRole,
    input.classId
  );

  const assessedAt = parseDateOnlyUtc(input.assessedAtStr);
  const studentIds = [...new Set(input.records.map((r) => uuidSchema.parse(r.studentId)))];

  return rawPrisma.$transaction(async (tx) => {
    const subject = await tx.subject.findFirst({
      where: { id: subjectId, schoolId },
      select: { id: true, name: true },
    });
    if (!subject) {
      throw new Error("Mata pelajaran tidak ditemukan pada sekolah ini.");
    }

    const ownedStudents = await tx.student.findMany({
      where: {
        schoolId,
        classId: cls.id,
        id: { in: studentIds },
      },
      select: { id: true },
    });
    if (ownedStudents.length !== studentIds.length) {
      throw new Error(
        "Sebagian siswa tidak terdaftar pada kelas atau sekolah ini."
      );
    }

    for (const rec of input.records) {
      if (rec.score < 0 || rec.score > input.maxScore || rec.score > 100) {
        throw new Error(
          `Nilai siswa harus berada dalam rentang 0 sampai ${Math.min(100, input.maxScore)}.`
        );
      }

      await tx.grade.upsert({
        where: {
          schoolId_studentId_subjectId_assessmentType_title_assessedAt: {
            schoolId,
            studentId: rec.studentId,
            subjectId: subject.id,
            assessmentType: input.assessmentType,
            title: input.title,
            assessedAt,
          },
        },
        update: {
          classId: cls.id,
          academicYearId: cls.academicYearId,
          score: rec.score,
          maxScore: input.maxScore,
          semester: input.semester,
          notes: rec.notes,
          recordedBy: actorUserId,
        },
        create: {
          schoolId,
          studentId: rec.studentId,
          classId: cls.id,
          subjectId: subject.id,
          academicYearId: cls.academicYearId,
          assessmentType: input.assessmentType,
          title: input.title,
          score: rec.score,
          maxScore: input.maxScore,
          semester: input.semester,
          assessedAt,
          notes: rec.notes,
          recordedBy: actorUserId,
        },
      });
    }

    return { savedCount: input.records.length, subjectName: subject.name };
  });
}

/** Menandai entri `wa_logs` berstatus `link_generated` menjadi `manual_sent`. */
export async function markWaLogManualSentForSchool(
  rawSchoolId: string,
  rawActorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  rawWaLogId: string
): Promise<{ id: string; status: WaStatus }> {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const actorUserId = uuidSchema.parse(rawActorUserId);
  const waLogId = uuidSchema.parse(rawWaLogId);

  if (actorRole === "treasurer") {
    throw new ForbiddenError(
      "Bendahara tidak memiliki akses ke log WA laporan akademik."
    );
  }

  const existing = await rawPrisma.waLog.findFirst({
    where: {
      id: waLogId,
      schoolId,
      ...(actorRole === "teacher" ? { sentBy: actorUserId } : {}),
    },
    select: { id: true, status: true, channel: true },
  });

  if (!existing) {
    throw new Error("Catatan log WhatsApp tidak ditemukan pada akun/sekolah Anda.");
  }

  if (existing.channel !== "wa_me") {
    throw new Error("Hanya tautan fallback wa.me yang dapat ditandai manual.");
  }

  await rawPrisma.waLog.updateMany({
    where: { id: existing.id, schoolId },
    data: {
      status: "manual_sent",
      sentAt: new Date(),
    },
  });

  return { id: existing.id, status: "manual_sent" };
}

/**
 * Mengambil dataset absensi & nilai lengkap untuk satu kelas yang diotorisasi,
 * terkunci ketat pada `schoolId` dan aturan kelas wali (`teacher` vs `school_admin`).
 */
export async function getClassProgressDatasetForActor(
  rawSchoolId: string,
  rawActorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  input: {
    classId: string;
    semester: "all" | 1 | 2;
  }
) {
  const schoolId = uuidSchema.parse(rawSchoolId);
  const cls = await assertClassAccessForSchoolActor(
    schoolId,
    rawActorUserId,
    actorRole,
    input.classId
  );

  const [classMeta, students, attendances, grades] = await Promise.all([
    rawPrisma.class.findFirstOrThrow({
      where: { id: cls.id, schoolId },
      select: {
        id: true,
        name: true,
        academicYearId: true,
        academicYear: { select: { name: true } },
      },
    }),
    rawPrisma.student.findMany({
      where: { schoolId, classId: cls.id, status: "active" },
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        nis: true,
        fullName: true,
        parentName: true,
        parentWaNumber: true,
      },
    }),
    rawPrisma.attendance.findMany({
      where: { schoolId, classId: cls.id },
      select: {
        studentId: true,
        status: true,
      },
    }),
    rawPrisma.grade.findMany({
      where: {
        schoolId,
        classId: cls.id,
        ...(input.semester !== "all" ? { semester: input.semester } : {}),
      },
      orderBy: { assessedAt: "desc" },
      select: {
        studentId: true,
        subjectId: true,
        score: true,
        maxScore: true,
        assessedAt: true,
        subject: { select: { name: true, code: true } },
      },
    }),
  ]);

  return {
    classId: classMeta.id,
    className: classMeta.name,
    academicYearName: classMeta.academicYear.name,
    students,
    attendances,
    grades: grades.map((g) => ({
      studentId: g.studentId,
      subjectId: g.subjectId,
      subjectName: g.subject.name,
      subjectCode: g.subject.code,
      score: Number(g.score),
      maxScore: Number(g.maxScore),
      assessedAt: g.assessedAt.toISOString().slice(0, 10),
    })),
  };
}
