import { z } from "zod";
import { maskWaNumber, normalizeWaNumber } from "@/lib/integrations/whatsapp/utils";

export type ProgressTier = "unggul" | "tuntas" | "perlu_dikembangkan";
export type AttendanceTier = "unggul" | "baik" | "perlu_perhatian" | "kosong";

export const progressFilterSchema = z
  .object({
    classId: z.string().uuid("Pilih kelas terlebih dahulu."),
    semester: z
      .union([z.literal("all"), z.literal(1), z.literal(2)])
      .default("all"),
    kkmThreshold: z.coerce
      .number()
      .min(1, "Batas KKM minimal 1.")
      .max(100, "Batas KKM maksimal 100.")
      .default(75),
    unggulThreshold: z.coerce
      .number()
      .min(1, "Batas Unggul minimal 1.")
      .max(100, "Batas Unggul maksimal 100.")
      .default(85),
  })
  .superRefine((val, ctx) => {
    if (val.unggulThreshold < val.kkmThreshold) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Batas Unggul tidak boleh lebih rendah dari KKM.",
        path: ["unggulThreshold"],
      });
    }
  });

export type ProgressFilterInput = z.infer<typeof progressFilterSchema>;

export interface SubjectProgressStat {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  assessmentCount: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  latestScore: number;
  tier: ProgressTier;
}

export interface AttendanceProgressStat {
  present: number;
  sick: number;
  permit: number;
  absent: number;
  totalDays: number;
  attendanceRatePct: number | null;
  tier: AttendanceTier;
}

export interface StudentProgressSummary {
  studentId: string;
  nis: string;
  fullName: string;
  parentName: string | null;
  hasValidWa: boolean;
  maskedWa: string;
  attendance: AttendanceProgressStat;
  subjects: SubjectProgressStat[];
  overallAverage: number | null;
  counts: {
    unggul: number;
    tuntas: number;
    perluDikembangkan: number;
  };
  strengths: string[];
  developmentAreas: string[];
  hasAnyData: boolean;
}

export interface ClassProgressOverview {
  classId: string;
  className: string;
  academicYearName: string;
  schoolName: string;
  semester: "all" | 1 | 2;
  kkmThreshold: number;
  unggulThreshold: number;
  students: StudentProgressSummary[];
}

export const PROGRESS_TIER_LABEL_ID: Record<ProgressTier, string> = {
  unggul: "Unggul",
  tuntas: "Tuntas",
  perlu_dikembangkan: "Perlu Dikembangkan",
};

export function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export function formatScoreId(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

/** Menentukan kategori capaian nilai rata-rata mapel berdasarkan KKM & batas Unggul. */
export function classifySubjectScore(
  averageScore: number,
  kkmThreshold: number,
  unggulThreshold: number
): ProgressTier {
  if (averageScore >= unggulThreshold) return "unggul";
  if (averageScore >= kkmThreshold) return "tuntas";
  return "perlu_dikembangkan";
}

/** Menentukan persentase dan kategori kedisiplinan kehadiran siswa. */
export function classifyAttendance(params: {
  present: number;
  absent: number;
  totalDays: number;
}): { attendanceRatePct: number | null; tier: AttendanceTier } {
  if (params.totalDays <= 0) {
    return { attendanceRatePct: null, tier: "kosong" };
  }

  const attendanceRatePct = Math.round(
    (params.present / params.totalDays) * 100
  );

  if (attendanceRatePct >= 95 && params.absent === 0) {
    return { attendanceRatePct, tier: "unggul" };
  }
  if (attendanceRatePct >= 85 && params.absent <= 2) {
    return { attendanceRatePct, tier: "baik" };
  }
  return { attendanceRatePct, tier: "perlu_perhatian" };
}

export interface RawProgressAttendanceRow {
  studentId: string;
  status: "present" | "sick" | "permit" | "absent";
}

export interface RawProgressGradeRow {
  studentId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  score: number;
  maxScore: number;
  assessedAt: string;
}

/**
 * Menghitung statistik kehadiran, rata-rata nilai per mapel (dinormalisasi skala 100),
 * serta rangkuman otomatis Keunggulan & Area Perlu Dikembangkan untuk satu siswa.
 */
export function computeStudentProgressSummary(params: {
  student: {
    id: string;
    nis: string;
    fullName: string;
    parentName: string | null;
    parentWaNumber?: string | null;
    hasValidWa?: boolean;
    maskedWa?: string;
  };
  attendances: RawProgressAttendanceRow[];
  grades: RawProgressGradeRow[];
  kkmThreshold: number;
  unggulThreshold: number;
}): StudentProgressSummary {
  const attCounts = { present: 0, sick: 0, permit: 0, absent: 0 };
  for (const row of params.attendances) {
    attCounts[row.status] += 1;
  }
  const totalDays =
    attCounts.present + attCounts.sick + attCounts.permit + attCounts.absent;
  const attClass = classifyAttendance({
    present: attCounts.present,
    absent: attCounts.absent,
    totalDays,
  });

  const attendance: AttendanceProgressStat = {
    ...attCounts,
    totalDays,
    attendanceRatePct: attClass.attendanceRatePct,
    tier: attClass.tier,
  };

  // Kelompokkan nilai per mata pelajaran, dinormalisasi ke skala 0-100
  const bySubject = new Map<
    string,
    {
      subjectId: string;
      subjectName: string;
      subjectCode: string | null;
      entries: Array<{ normalized: number; assessedAt: string }>;
    }
  >();

  for (const g of params.grades) {
    const safeMax = g.maxScore > 0 ? g.maxScore : 100;
    const normalized = roundOneDecimal(
      Math.max(0, Math.min(100, (g.score / safeMax) * 100))
    );
    const existing = bySubject.get(g.subjectId) ?? {
      subjectId: g.subjectId,
      subjectName: g.subjectName,
      subjectCode: g.subjectCode,
      entries: [],
    };
    existing.entries.push({ normalized, assessedAt: g.assessedAt });
    bySubject.set(g.subjectId, existing);
  }

  const subjects: SubjectProgressStat[] = [...bySubject.values()]
    .map((group) => {
      const scores = group.entries.map((e) => e.normalized);
      const sum = scores.reduce((acc, s) => acc + s, 0);
      const averageScore = roundOneDecimal(sum / scores.length);
      const sortedByDate = [...group.entries].sort((a, b) =>
        b.assessedAt.localeCompare(a.assessedAt)
      );

      return {
        subjectId: group.subjectId,
        subjectName: group.subjectName,
        subjectCode: group.subjectCode,
        assessmentCount: scores.length,
        averageScore,
        highestScore: Math.max(...scores),
        lowestScore: Math.min(...scores),
        latestScore: sortedByDate[0]?.normalized ?? averageScore,
        tier: classifySubjectScore(
          averageScore,
          params.kkmThreshold,
          params.unggulThreshold
        ),
      };
    })
    .sort((a, b) => a.subjectName.localeCompare(b.subjectName));

  const overallAverage =
    subjects.length > 0
      ? roundOneDecimal(
          subjects.reduce((acc, s) => acc + s.averageScore, 0) / subjects.length
        )
      : null;

  const unggulSubjects = subjects
    .filter((s) => s.tier === "unggul")
    .sort((a, b) => b.averageScore - a.averageScore);
  const tuntasSubjects = subjects
    .filter((s) => s.tier === "tuntas")
    .sort((a, b) => b.averageScore - a.averageScore);
  const weakSubjects = subjects
    .filter((s) => s.tier === "perlu_dikembangkan")
    .sort((a, b) => a.averageScore - b.averageScore);

  const strengths: string[] = [];
  const developmentAreas: string[] = [];
  const hasAnyData = totalDays > 0 || subjects.length > 0;

  if (!hasAnyData) {
    strengths.push("Belum ada data nilai dan kehadiran pada periode terpilih.");
  } else {
    if (unggulSubjects.length > 0) {
      const topList = unggulSubjects
        .slice(0, 3)
        .map((s) => `${s.subjectName} (${formatScoreId(s.averageScore)})`)
        .join(", ");
      strengths.push(
        `Menunjukkan penguasaan sangat baik pada mata pelajaran ${topList}.`
      );
    } else if (tuntasSubjects.length > 0) {
      const best = tuntasSubjects[0];
      strengths.push(
        `Sudah mencapai ketuntasan pada ${tuntasSubjects.length} mata pelajaran, tertinggi di ${best.subjectName} (${formatScoreId(best.averageScore)}).`
      );
    }

    if (attendance.tier === "unggul" && attendance.attendanceRatePct !== null) {
      strengths.push(
        `Kedisiplinan kehadiran sangat baik (${attendance.attendanceRatePct}% hadir tanpa alpa).`
      );
    } else if (
      attendance.tier === "baik" &&
      attendance.attendanceRatePct !== null
    ) {
      strengths.push(
        `Tingkat kehadiran terjaga baik sebesar ${attendance.attendanceRatePct}%.`
      );
    }

    if (strengths.length === 0 && subjects.length > 0) {
      const highest = [...subjects].sort(
        (a, b) => b.averageScore - a.averageScore
      )[0];
      strengths.push(
        `Capaian tertinggi sementara berada pada ${highest.subjectName} (${formatScoreId(highest.averageScore)}).`
      );
    }

    if (weakSubjects.length > 0) {
      const focusList = weakSubjects
        .slice(0, 3)
        .map(
          (s) =>
            `${s.subjectName} (${formatScoreId(s.averageScore)}, dari ${s.assessmentCount} penilaian)`
        )
        .join(", ");
      developmentAreas.push(
        `Perlu pendampingan tambahan pada ${focusList} karena masih di bawah batas tuntas (${params.kkmThreshold}).`
      );
    }

    if (
      attendance.tier === "perlu_perhatian" &&
      attendance.attendanceRatePct !== null
    ) {
      developmentAreas.push(
        `Kehadiran perlu ditingkatkan (${attendance.attendanceRatePct}% hadir, Alpa ${attendance.absent} hari).`
      );
    }

    if (developmentAreas.length === 0 && subjects.length > 0) {
      developmentAreas.push(
        "Seluruh mata pelajaran dan kehadiran sudah baik; pertahankan konsistensi belajar serta latihan pengayaan."
      );
    }
  }

  const normalizedWa = params.student.parentWaNumber
    ? normalizeWaNumber(params.student.parentWaNumber)
    : null;
  const hasValidWa =
    params.student.hasValidWa !== undefined
      ? params.student.hasValidWa
      : Boolean(normalizedWa);
  const maskedWa = hasValidWa
    ? (params.student.maskedWa ?? maskWaNumber(normalizedWa))
    : "-";

  return {
    studentId: params.student.id,
    nis: params.student.nis,
    fullName: params.student.fullName,
    parentName: params.student.parentName,
    hasValidWa,
    maskedWa,
    attendance,
    subjects,
    overallAverage,
    counts: {
      unggul: unggulSubjects.length,
      tuntas: tuntasSubjects.length,
      perluDikembangkan: weakSubjects.length,
    },
    strengths,
    developmentAreas,
    hasAnyData,
  };
}

/** Mengolah seluruh daftar siswa dalam satu kelas menjadi ringkasan statistik perkembangan. */
export function computeClassProgressList(params: {
  students: Array<{
    id: string;
    nis: string;
    fullName: string;
    parentName: string | null;
    parentWaNumber?: string | null;
    hasValidWa?: boolean;
    maskedWa?: string;
  }>;
  attendances: RawProgressAttendanceRow[];
  grades: RawProgressGradeRow[];
  kkmThreshold: number;
  unggulThreshold: number;
}): StudentProgressSummary[] {
  const attByStudent = new Map<string, RawProgressAttendanceRow[]>();
  for (const a of params.attendances) {
    const list = attByStudent.get(a.studentId) ?? [];
    list.push(a);
    attByStudent.set(a.studentId, list);
  }

  const gradesByStudent = new Map<string, RawProgressGradeRow[]>();
  for (const g of params.grades) {
    const list = gradesByStudent.get(g.studentId) ?? [];
    list.push(g);
    gradesByStudent.set(g.studentId, list);
  }

  return params.students.map((student) =>
    computeStudentProgressSummary({
      student,
      attendances: attByStudent.get(student.id) ?? [],
      grades: gradesByStudent.get(student.id) ?? [],
      kkmThreshold: params.kkmThreshold,
      unggulThreshold: params.unggulThreshold,
    })
  );
}

/** Membentuk pesan WhatsApp Rangkuman Perkembangan Siswa (Bahasa Indonesia). */
export function formatProgressSummaryWaMessage(params: {
  summary: StudentProgressSummary;
  className: string;
  academicYearName: string;
  semester: "all" | 1 | 2;
  schoolName: string;
}): string {
  const wali = params.summary.parentName?.trim() || "Wali Murid";
  const semesterLabel =
    params.semester === "all"
      ? `Semua Semester (${params.academicYearName})`
      : `Semester ${params.semester} (${params.academicYearName})`;

  const att = params.summary.attendance;
  const attLine =
    att.totalDays > 0 && att.attendanceRatePct !== null
      ? `Kehadiran: Hadir ${att.present} hari (${att.attendanceRatePct}%), Sakit ${att.sick}, Izin ${att.permit}, Alpa ${att.absent}`
      : "Kehadiran: Belum ada catatan absensi pada periode ini";

  const subjectLines =
    params.summary.subjects.length > 0
      ? params.summary.subjects.map(
          (s) =>
            `- ${s.subjectName}: ${formatScoreId(s.averageScore)} (${PROGRESS_TIER_LABEL_ID[s.tier]})`
        )
      : ["- Belum ada nilai tercatat pada periode ini"];

  const strengthLines = params.summary.strengths.map((item) => `- ${item}`);
  const devLines = params.summary.developmentAreas.map((item) => `- ${item}`);

  return [
    `Yth. Bapak/Ibu ${wali},`,
    "",
    `Rangkuman perkembangan ananda ${params.summary.fullName} (Kelas ${params.className})`,
    `Periode: ${semesterLabel}`,
    "",
    attLine,
    "Nilai per Mata Pelajaran:",
    ...subjectLines,
    "",
    "Keunggulan:",
    ...strengthLines,
    ...(devLines.length > 0
      ? ["", "Area Perlu Dikembangkan:", ...devLines]
      : []),
    "",
    "Terima kasih atas pendampingan Bapak/Ibu.",
    params.schoolName,
  ].join("\n");
}
