import { type UserRole } from "@prisma/client";
import { assertSchoolRoleAccess, type TenantContext } from "@/lib/auth/tenant";
import { db, getSchoolAccessInfo } from "@/lib/db";
import {
  assertClassAccessForSchoolActor,
  getClassProgressDatasetForActor,
  listAccessibleClassesForTeacher,
  markWaLogManualSentForSchool,
  parseDateOnlyUtc,
  upsertAttendanceBatchForSchool,
  upsertGradesBatchForSchool,
} from "@/lib/db/teacher";
import { env } from "@/lib/env";
import {
  dispatchWaNotification,
  maskWaNumber,
  normalizeWaNumber,
} from "@/lib/integrations/whatsapp";
import { type WhatsAppGateway } from "@/lib/integrations/whatsapp/types";
import {
  computeClassProgressList,
  progressFilterSchema,
  type ClassProgressOverview,
} from "./progress";
import {
  dispatchTeacherWaBatchSchema,
  getJakartaTodayDateString,
  saveAttendanceBatchSchema,
  saveGradesBatchSchema,
} from "./schemas";

/** Memastikan pemanggil adalah Guru atau Admin TU sekolah aktif. */
export function ensureTeacherModuleContext(ctx: TenantContext) {
  return assertSchoolRoleAccess(ctx, ["teacher", "school_admin"]);
}

export interface TeacherWorkspaceData {
  schoolName: string;
  whatsappGatewayEnabled: boolean;
  todayDate: string;
  classes: Array<{
    id: string;
    name: string;
    academicYearId: string;
    academicYearName: string;
    academicYearActive: boolean;
    studentCount: number;
  }>;
  students: Array<{
    id: string;
    nis: string;
    fullName: string;
    classId: string;
    parentName: string | null;
    hasValidWa: boolean;
    maskedWa: string;
  }>;
  subjects: Array<{
    id: string;
    name: string;
    code: string | null;
  }>;
  attendances: Array<{
    id: string;
    studentId: string;
    classId: string;
    date: string; // YYYY-MM-DD
    status: "present" | "sick" | "permit" | "absent";
    notes: string | null;
  }>;
  grades: Array<{
    id: string;
    studentId: string;
    studentName: string;
    studentNis: string;
    classId: string;
    subjectId: string;
    subjectName: string;
    assessmentType: "assignment" | "quiz" | "exam";
    title: string;
    score: number;
    maxScore: number;
    semester: 1 | 2;
    assessedAt: string; // YYYY-MM-DD
    notes: string | null;
  }>;
  waLogs: Array<{
    id: string;
    studentId: string;
    studentName: string;
    messageType: "attendance" | "grades" | "invoice_reminder";
    referenceDate: string | null;
    maskedRecipient: string;
    messagePreview: string;
    channel: "gateway" | "wa_me";
    provider: string;
    mode: "sandbox" | "production";
    status:
      | "queued"
      | "sent"
      | "delivered"
      | "failed"
      | "link_generated"
      | "manual_sent";
    sentAt: string | null;
    createdAt: string;
  }>;
}

/**
 * Memuat seluruh data operasional Guru untuk sekolah & kelas yang boleh diakses.
 */
export async function getTeacherWorkspaceData(
  schoolId: string,
  actorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">
): Promise<TeacherWorkspaceData> {
  const tenantDb = db.forTenant(schoolId);
  const todayDate = getJakartaTodayDateString();

  const [schoolInfo, accessibleClasses, subjects] = await Promise.all([
    getSchoolAccessInfo(schoolId),
    listAccessibleClassesForTeacher(schoolId, actorUserId, actorRole),
    tenantDb.subject.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);

  const accessibleClassIds = accessibleClasses.map((c) => c.id);
  const currentMonthStart = parseDateOnlyUtc(`${todayDate.slice(0, 7)}-01`);

  if (accessibleClassIds.length === 0) {
    return {
      schoolName: schoolInfo?.name ?? "Sekolah Demo",
      whatsappGatewayEnabled: Boolean(
        schoolInfo?.featureFlags.whatsapp_notification
      ),
      todayDate,
      classes: [],
      students: [],
      subjects,
      attendances: [],
      grades: [],
      waLogs: [],
    };
  }

  const [students, attendances, grades, waLogs] = await Promise.all([
    tenantDb.student.findMany({
      where: {
        classId: { in: accessibleClassIds },
        status: "active",
      },
      orderBy: [{ fullName: "asc" }],
      select: {
        id: true,
        nis: true,
        fullName: true,
        classId: true,
        parentName: true,
        parentWaNumber: true,
      },
    }),
    tenantDb.attendance.findMany({
      where: {
        classId: { in: accessibleClassIds },
        date: { gte: currentMonthStart },
      },
      orderBy: { date: "desc" },
      select: {
        id: true,
        studentId: true,
        classId: true,
        date: true,
        status: true,
        notes: true,
      },
    }),
    tenantDb.grade.findMany({
      where: { classId: { in: accessibleClassIds } },
      orderBy: [{ assessedAt: "desc" }, { createdAt: "desc" }],
      take: 400,
      select: {
        id: true,
        studentId: true,
        classId: true,
        subjectId: true,
        assessmentType: true,
        title: true,
        score: true,
        maxScore: true,
        semester: true,
        assessedAt: true,
        notes: true,
        student: { select: { fullName: true, nis: true } },
        subject: { select: { name: true } },
      },
    }),
    tenantDb.waLog.findMany({
      where: actorRole === "teacher" ? { sentBy: actorUserId } : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        studentId: true,
        messageType: true,
        referenceDate: true,
        recipientNumber: true,
        messageBody: true,
        channel: true,
        provider: true,
        mode: true,
        status: true,
        sentAt: true,
        createdAt: true,
        student: { select: { fullName: true } },
      },
    }),
  ]);

  const countByClass = new Map<string, number>();
  for (const s of students) {
    countByClass.set(s.classId, (countByClass.get(s.classId) ?? 0) + 1);
  }

  return {
    schoolName: schoolInfo?.name ?? "Sekolah Demo",
    whatsappGatewayEnabled: Boolean(
      schoolInfo?.featureFlags.whatsapp_notification
    ),
    todayDate,
    classes: accessibleClasses.map((c) => ({
      id: c.id,
      name: c.name,
      academicYearId: c.academicYearId,
      academicYearName: c.academicYear.name,
      academicYearActive: c.academicYear.isActive,
      studentCount: countByClass.get(c.id) ?? 0,
    })),
    students: students.map((s) => {
      const normalized = normalizeWaNumber(s.parentWaNumber);
      return {
        id: s.id,
        nis: s.nis,
        fullName: s.fullName,
        classId: s.classId,
        parentName: s.parentName,
        hasValidWa: Boolean(normalized),
        maskedWa: normalized ? maskWaNumber(normalized) : "-",
      };
    }),
    subjects,
    attendances: attendances.map((a) => ({
      id: a.id,
      studentId: a.studentId,
      classId: a.classId,
      date: a.date.toISOString().slice(0, 10),
      status: a.status,
      notes: a.notes,
    })),
    grades: grades.map((g) => ({
      id: g.id,
      studentId: g.studentId,
      studentName: g.student.fullName,
      studentNis: g.student.nis,
      classId: g.classId,
      subjectId: g.subjectId,
      subjectName: g.subject.name,
      assessmentType: g.assessmentType,
      title: g.title,
      score: Number(g.score),
      maxScore: Number(g.maxScore),
      semester: g.semester === 2 ? 2 : 1,
      assessedAt: g.assessedAt.toISOString().slice(0, 10),
      notes: g.notes,
    })),
    waLogs: waLogs.map((l) => ({
      id: l.id,
      studentId: l.studentId,
      studentName: l.student.fullName,
      messageType: l.messageType,
      referenceDate: l.referenceDate
        ? l.referenceDate.toISOString().slice(0, 10)
        : null,
      maskedRecipient: maskWaNumber(l.recipientNumber),
      messagePreview: l.messageBody.slice(0, 160),
      channel: l.channel,
      provider: l.provider,
      mode: l.mode,
      status: l.status,
      sentAt: l.sentAt?.toISOString() ?? null,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

export async function saveAttendanceBatchService(
  schoolId: string,
  actorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  rawInput: unknown
) {
  const input = saveAttendanceBatchSchema.parse(rawInput);
  return upsertAttendanceBatchForSchool(schoolId, actorUserId, actorRole, {
    classId: input.classId,
    dateStr: input.date,
    records: input.records,
  });
}

export async function saveGradesBatchService(
  schoolId: string,
  actorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  rawInput: unknown
) {
  const input = saveGradesBatchSchema.parse(rawInput);
  return upsertGradesBatchForSchool(schoolId, actorUserId, actorRole, {
    classId: input.classId,
    subjectId: input.subjectId,
    assessmentType: input.assessmentType,
    title: input.title,
    maxScore: input.maxScore,
    semester: input.semester,
    assessedAtStr: input.assessedAt,
    records: input.records,
  });
}

export interface WaDispatchStudentOutcome {
  studentId: string;
  studentName: string;
  ok: boolean;
  skippedInvalidWa: boolean;
  channel: "gateway" | "wa_me" | null;
  status: string | null;
  waMeUrl: string | null;
  waLogId: string | null;
  error: string | null;
}

/**
 * Mengirim atau menyiapkan laporan WA untuk satu/banyak siswa pada kelas yang diakses guru
 * dengan jeda pengiriman massal (`WA_SEND_DELAY_MS`) dan pencatatan ke `wa_logs`.
 */
export async function dispatchTeacherWaBatchService(
  schoolId: string,
  actorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  rawInput: unknown,
  options?: {
    gateway?: WhatsAppGateway;
    delayMs?: number;
  }
): Promise<{
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  outcomes: WaDispatchStudentOutcome[];
}> {
  const input = dispatchTeacherWaBatchSchema.parse(rawInput);
  await assertClassAccessForSchoolActor(
    schoolId,
    actorUserId,
    actorRole,
    input.classId
  );

  const tenantDb = db.forTenant(schoolId);
  const recipientIds = input.recipients.map((r) => r.studentId);
  const students = await tenantDb.student.findMany({
    where: {
      id: { in: recipientIds },
      classId: input.classId,
    },
    select: {
      id: true,
      fullName: true,
      parentWaNumber: true,
    },
  });

  const studentById = new Map(students.map((s) => [s.id, s]));
  const referenceDate =
    input.messageType === "attendance" && input.referenceDate
      ? parseDateOnlyUtc(input.referenceDate)
      : null;

  const delayMs = options?.delayMs ?? env.WA_SEND_DELAY_MS;
  const outcomes: WaDispatchStudentOutcome[] = [];

  for (let i = 0; i < input.recipients.length; i += 1) {
    const item = input.recipients[i];
    const student = studentById.get(item.studentId);

    if (!student) {
      outcomes.push({
        studentId: item.studentId,
        studentName: "Siswa tidak ditemukan",
        ok: false,
        skippedInvalidWa: false,
        channel: null,
        status: null,
        waMeUrl: null,
        waLogId: null,
        error: "Siswa tidak terdaftar pada kelas terpilih.",
      });
      continue;
    }

    const normalizedWa = normalizeWaNumber(student.parentWaNumber);
    if (!normalizedWa) {
      outcomes.push({
        studentId: student.id,
        studentName: student.fullName,
        ok: false,
        skippedInvalidWa: true,
        channel: null,
        status: null,
        waMeUrl: null,
        waLogId: null,
        error: "Nomor WA wali belum diisi atau tidak valid (-).",
      });
      continue;
    }

    if (
      i > 0 &&
      !input.preferFallbackWaMe &&
      delayMs > 0 &&
      outcomes.some((o) => o.ok && o.channel === "gateway")
    ) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    try {
      const dispatched = await dispatchWaNotification(
        {
          schoolId,
          studentId: student.id,
          messageType: input.messageType,
          referenceDate: referenceDate ?? undefined,
          recipientNumber: normalizedWa,
          messageBody: item.messageBody,
          sentByUserId: actorUserId,
          preferFallbackWaMe: input.preferFallbackWaMe,
        },
        options?.gateway
      );

      outcomes.push({
        studentId: student.id,
        studentName: student.fullName,
        ok: true,
        skippedInvalidWa: false,
        channel: dispatched.channel,
        status: dispatched.status,
        waMeUrl: dispatched.waMeUrl,
        waLogId: dispatched.waLogId,
        error: null,
      });
    } catch (err) {
      outcomes.push({
        studentId: student.id,
        studentName: student.fullName,
        ok: false,
        skippedInvalidWa: false,
        channel: null,
        status: "failed",
        waMeUrl: null,
        waLogId: null,
        error: err instanceof Error ? err.message : "Gagal memproses pengiriman WA.",
      });
    }
  }

  const sentCount = outcomes.filter((o) => o.ok).length;
  const skippedCount = outcomes.filter((o) => o.skippedInvalidWa).length;
  const failedCount = outcomes.filter(
    (o) => !o.ok && !o.skippedInvalidWa
  ).length;

  return {
    sentCount,
    skippedCount,
    failedCount,
    outcomes,
  };
}

export async function markWaLogManualSentService(
  schoolId: string,
  actorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  waLogId: string
) {
  return markWaLogManualSentForSchool(schoolId, actorUserId, actorRole, waLogId);
}

/**
 * Menghitung statistik dan rangkuman perkembangan per siswa dalam satu kelas
 * dengan penegakan isolasi tenant dan pembatasan kelas wali (`teacher` vs `school_admin`).
 */
export async function getClassStudentsProgressService(
  schoolId: string,
  actorUserId: string,
  actorRole: Exclude<UserRole, "super_admin">,
  rawInput: unknown
): Promise<ClassProgressOverview> {
  const input = progressFilterSchema.parse(rawInput);

  const [schoolInfo, dataset] = await Promise.all([
    getSchoolAccessInfo(schoolId),
    getClassProgressDatasetForActor(schoolId, actorUserId, actorRole, {
      classId: input.classId,
      semester: input.semester,
    }),
  ]);

  const students = computeClassProgressList({
    students: dataset.students.map((s) => {
      const normalized = normalizeWaNumber(s.parentWaNumber);
      return {
        id: s.id,
        nis: s.nis,
        fullName: s.fullName,
        parentName: s.parentName,
        hasValidWa: Boolean(normalized),
        maskedWa: normalized ? maskWaNumber(normalized) : "-",
      };
    }),
    attendances: dataset.attendances,
    grades: dataset.grades,
    kkmThreshold: input.kkmThreshold,
    unggulThreshold: input.unggulThreshold,
  });

  return {
    classId: dataset.classId,
    className: dataset.className,
    academicYearName: dataset.academicYearName,
    schoolName: schoolInfo?.name ?? "Sekolah Demo",
    semester: input.semester,
    kkmThreshold: input.kkmThreshold,
    unggulThreshold: input.unggulThreshold,
    students,
  };
}
