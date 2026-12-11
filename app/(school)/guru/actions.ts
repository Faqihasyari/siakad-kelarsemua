"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSchoolRole } from "@/lib/auth";
import {
  dispatchTeacherWaBatchService,
  getClassStudentsProgressService,
  markWaLogManualSentService,
  saveAttendanceBatchService,
  saveGradesBatchService,
  type WaDispatchStudentOutcome,
} from "@/lib/teacher";
import { type ClassProgressOverview } from "@/lib/teacher/progress";

export interface TeacherActionResult {
  ok: boolean;
  message: string;
}

export interface WaDispatchActionResult extends TeacherActionResult {
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  outcomes: WaDispatchStudentOutcome[];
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

export async function saveAttendanceBatchAction(input: {
  classId: string;
  date: string;
  records: Array<{
    studentId: string;
    status: "present" | "sick" | "permit" | "absent";
    notes?: string | null;
  }>;
}): Promise<TeacherActionResult> {
  const ctx = await requireSchoolRole(["teacher", "school_admin"]);
  try {
    const res = await saveAttendanceBatchService(
      ctx.schoolId,
      ctx.userId,
      ctx.role as "teacher" | "school_admin",
      input
    );
    revalidatePath("/guru");
    return {
      ok: true,
      message: `Absensi ${res.savedCount} siswa Kelas ${res.className} berhasil disimpan.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menyimpan absensi harian."),
    };
  }
}

export async function saveGradesBatchAction(input: {
  classId: string;
  subjectId: string;
  assessmentType: "assignment" | "quiz" | "exam";
  title: string;
  maxScore: number;
  semester: 1 | 2;
  assessedAt: string;
  records: Array<{
    studentId: string;
    score: number;
    notes?: string | null;
  }>;
}): Promise<TeacherActionResult> {
  const ctx = await requireSchoolRole(["teacher", "school_admin"]);
  try {
    const res = await saveGradesBatchService(
      ctx.schoolId,
      ctx.userId,
      ctx.role as "teacher" | "school_admin",
      input
    );
    revalidatePath("/guru");
    return {
      ok: true,
      message: `Nilai ${res.subjectName} untuk ${res.savedCount} siswa berhasil disimpan.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal menyimpan nilai siswa."),
    };
  }
}

export async function dispatchTeacherWaBatchAction(input: {
  messageType: "attendance" | "grades";
  classId: string;
  referenceDate?: string | null;
  preferFallbackWaMe: boolean;
  recipients: Array<{
    studentId: string;
    messageBody: string;
  }>;
}): Promise<WaDispatchActionResult> {
  const ctx = await requireSchoolRole(["teacher", "school_admin"]);
  try {
    const res = await dispatchTeacherWaBatchService(
      ctx.schoolId,
      ctx.userId,
      ctx.role as "teacher" | "school_admin",
      input
    );
    revalidatePath("/guru");

    const modeLabel = input.preferFallbackWaMe
      ? "tautan WhatsApp (wa.me) disiapkan"
      : "berhasil dikirim melalui WhatsApp";

    return {
      ok: res.sentCount > 0,
      message: `${res.sentCount} pesan ${modeLabel}${
        res.skippedCount > 0
          ? `, ${res.skippedCount} dilewati (belum ada WA valid)`
          : ""
      }${res.failedCount > 0 ? `, ${res.failedCount} gagal` : ""}.`,
      sentCount: res.sentCount,
      skippedCount: res.skippedCount,
      failedCount: res.failedCount,
      outcomes: res.outcomes,
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal memproses pengiriman laporan WA."),
      sentCount: 0,
      skippedCount: 0,
      failedCount: 0,
      outcomes: [],
    };
  }
}

export async function markWaLogManualSentAction(
  waLogId: string
): Promise<TeacherActionResult> {
  const ctx = await requireSchoolRole(["teacher", "school_admin"]);
  try {
    await markWaLogManualSentService(
      ctx.schoolId,
      ctx.userId,
      ctx.role as "teacher" | "school_admin",
      waLogId
    );
    revalidatePath("/guru");
    return {
      ok: true,
      message: "Status pengiriman wa.me ditandai sudah dikirim manual.",
    };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(err, "Gagal memperbarui status log WA."),
    };
  }
}

export async function loadClassProgressAction(input: {
  classId: string;
  semester: "all" | 1 | 2;
  kkmThreshold: number;
  unggulThreshold: number;
}): Promise<{
  ok: boolean;
  message: string;
  data: ClassProgressOverview | null;
}> {
  const ctx = await requireSchoolRole(["teacher", "school_admin"]);
  try {
    const data = await getClassStudentsProgressService(
      ctx.schoolId,
      ctx.userId,
      ctx.role as "teacher" | "school_admin",
      input
    );
    return { ok: true, message: "Statistik perkembangan dimuat.", data };
  } catch (err) {
    return {
      ok: false,
      message: getFriendlyError(
        err,
        "Gagal memuat statistik perkembangan siswa."
      ),
      data: null,
    };
  }
}
