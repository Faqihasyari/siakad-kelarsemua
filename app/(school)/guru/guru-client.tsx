"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpenCheck,
  CalendarCheck,
  CheckCircle2,
  Download,
  Home,
  LogOut,
  MessageSquare,
  Save,
  Send,
  TrendingUp,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { type TeacherWorkspaceData } from "@/lib/teacher";
import {
  formatProgressSummaryWaMessage,
  type ClassProgressOverview,
  type StudentProgressSummary,
} from "@/lib/teacher/progress";
import {
  ASSESSMENT_LABEL_ID,
  ATTENDANCE_LABEL_ID,
  formatAttendanceWaMessage,
  formatGradesWaMessage,
  prepareWaRecipientsPreview,
} from "@/lib/teacher/schemas";
import { cn, formatTanggalJakarta } from "@/lib/utils";
import {
  loadClassProgressAction,
  markWaLogManualSentAction,
  saveAttendanceBatchAction,
  saveGradesBatchAction,
} from "./actions";
import { StudentProgressPanel } from "./student-progress-panel";
import { WaDispatchModal } from "./wa-dispatch-modal";

type GuruTab = "home" | "attendance" | "grades" | "progress" | "wa_logs";
type AttendanceStatus = "present" | "sick" | "permit" | "absent";
type AssessmentType = "assignment" | "quiz" | "exam";

interface GuruClientProps {
  schoolName: string;
  teacherName: string;
  teacherEmail: string;
  sandboxMode: boolean;
  data: TeacherWorkspaceData;
  initialProgress: ClassProgressOverview | null;
}

const ATTENDANCE_CHIPS: Array<{
  status: AttendanceStatus;
  letter: "H" | "S" | "I" | "A";
  label: string;
  activeClass: string;
}> = [
  {
    status: "present",
    letter: "H",
    label: "Hadir",
    activeClass: "bg-successbg text-successtext border-successtext/30",
  },
  {
    status: "sick",
    letter: "S",
    label: "Sakit",
    activeClass: "bg-warningbg text-warningtext border-warningtext/30",
  },
  {
    status: "permit",
    letter: "I",
    label: "Izin",
    activeClass: "bg-infobg text-infotext border-infotext/30",
  },
  {
    status: "absent",
    letter: "A",
    label: "Alpa",
    activeClass: "bg-dangerbg text-dangertext border-dangertext/30",
  },
];

const WA_STATUS_BADGE: Record<
  TeacherWorkspaceData["waLogs"][number]["status"],
  { label: string; variant: "success" | "warning" | "info" | "danger" | "neutral" }
> = {
  queued: { label: "Antrean", variant: "neutral" },
  sent: { label: "Terkirim (Sandbox)", variant: "success" },
  delivered: { label: "Diterima", variant: "success" },
  failed: { label: "Gagal", variant: "danger" },
  link_generated: { label: "Link Dibuat", variant: "warning" },
  manual_sent: { label: "Terkirim Manual", variant: "info" },
};

export function GuruClient({
  schoolName,
  teacherName,
  teacherEmail,
  sandboxMode,
  data,
  initialProgress,
}: GuruClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<GuruTab>("attendance");
  const [selectedClassId, setSelectedClassId] = useState<string>(
    data.classes[0]?.id ?? ""
  );
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [isPending, startTransition] = useTransition();
  const [isProgressLoading, startProgressLoad] = useTransition();
  const [progressOverview, setProgressOverview] =
    useState<ClassProgressOverview | null>(initialProgress);
  const [progressWaDraft, setProgressWaDraft] = useState<{
    students: StudentProgressSummary[];
    overview: ClassProgressOverview;
  } | null>(null);

  // =========================================================================
  // State Absensi (03A)
  // =========================================================================
  const [attendanceDate, setAttendanceDate] = useState<string>(data.todayDate);
  const [attendanceSubView, setAttendanceSubView] = useState<"input" | "recap">(
    "input"
  );
  const [attendanceEdits, setAttendanceEdits] = useState<
    Record<string, { status: AttendanceStatus; notes: string }>
  >({});
  const [waModalMode, setWaModalMode] = useState<
    "attendance" | "grades" | "progress" | null
  >(null);

  // =========================================================================
  // State Nilai (06A)
  // =========================================================================
  const [gradeSubView, setGradeSubView] = useState<"input" | "recap">("input");
  const [gradeSubjectId, setGradeSubjectId] = useState<string>(
    data.subjects[0]?.id ?? ""
  );
  const [gradeType, setGradeType] = useState<AssessmentType>("quiz");
  const [gradeTitle, setGradeTitle] = useState<string>("Ulangan Harian 1");
  const [gradeSemester, setGradeSemester] = useState<1 | 2>(1);
  const [gradeDate, setGradeDate] = useState<string>(data.todayDate);
  const [gradeMaxScore, setGradeMaxScore] = useState<string>("100");
  const [gradeInputs, setGradeInputs] = useState<
    Record<string, { score: string; notes: string }>
  >({});

  // =========================================================================
  // Filter Tab Log WA (6.7)
  // =========================================================================
  const [waTypeFilter, setWaTypeFilter] = useState<
    "all" | "attendance" | "grades"
  >("all");
  const [waStatusFilter, setWaStatusFilter] = useState<string>("all");

  const activeClass = useMemo(
    () => data.classes.find((c) => c.id === selectedClassId) ?? null,
    [data.classes, selectedClassId]
  );

  const classStudents = useMemo(
    () => data.students.filter((s) => s.classId === selectedClassId),
    [data.students, selectedClassId]
  );

  // Gabungkan data absensi server pada tanggal+kelas terpilih dengan edit lokal guru
  const currentAttendanceMap = useMemo(() => {
    const serverByStudent = new Map<
      string,
      { status: AttendanceStatus; notes: string }
    >();
    for (const row of data.attendances) {
      if (row.classId === selectedClassId && row.date === attendanceDate) {
        serverByStudent.set(row.studentId, {
          status: row.status,
          notes: row.notes ?? "",
        });
      }
    }

    const merged = new Map<string, { status: AttendanceStatus; notes: string }>();
    for (const s of classStudents) {
      const editKey = `${selectedClassId}:${attendanceDate}:${s.id}`;
      const local = attendanceEdits[editKey];
      if (local) {
        merged.set(s.id, local);
      } else if (serverByStudent.has(s.id)) {
        merged.set(s.id, serverByStudent.get(s.id)!);
      } else {
        merged.set(s.id, { status: "present", notes: "" });
      }
    }
    return merged;
  }, [
    classStudents,
    data.attendances,
    selectedClassId,
    attendanceDate,
    attendanceEdits,
  ]);

  const attendanceCounts = useMemo(() => {
    const counts = { present: 0, sick: 0, permit: 0, absent: 0 };
    for (const val of currentAttendanceMap.values()) {
      counts[val.status] += 1;
    }
    return counts;
  }, [currentAttendanceMap]);

  const attendanceMonthlyRecap = useMemo(() => {
    return classStudents.map((student) => {
      const counts = { present: 0, sick: 0, permit: 0, absent: 0 };
      for (const att of data.attendances) {
        if (att.classId === selectedClassId && att.studentId === student.id) {
          counts[att.status] += 1;
        }
      }
      return { student, ...counts };
    });
  }, [classStudents, data.attendances, selectedClassId]);

  const gradeMonthlyRecap = useMemo(() => {
    return data.grades.filter(
      (g) =>
        g.classId === selectedClassId &&
        (!gradeSubjectId || g.subjectId === gradeSubjectId)
    );
  }, [data.grades, selectedClassId, gradeSubjectId]);

  const filteredWaLogs = useMemo(() => {
    return data.waLogs.filter((l) => {
      if (waTypeFilter !== "all" && l.messageType !== waTypeFilter) {
        return false;
      }
      if (waStatusFilter !== "all" && l.status !== waStatusFilter) {
        return false;
      }
      return true;
    });
  }, [data.waLogs, waTypeFilter, waStatusFilter]);

  function setStudentAttendanceStatus(
    studentId: string,
    status: AttendanceStatus
  ) {
    const editKey = `${selectedClassId}:${attendanceDate}:${studentId}`;
    const current = currentAttendanceMap.get(studentId) ?? {
      status: "present" as AttendanceStatus,
      notes: "",
    };
    setAttendanceEdits((prev) => ({
      ...prev,
      [editKey]: {
        status,
        notes: status === "present" ? "" : current.notes,
      },
    }));
  }

  function setStudentAttendanceNotes(studentId: string, notes: string) {
    const editKey = `${selectedClassId}:${attendanceDate}:${studentId}`;
    const current = currentAttendanceMap.get(studentId) ?? {
      status: "present" as AttendanceStatus,
      notes: "",
    };
    setAttendanceEdits((prev) => ({
      ...prev,
      [editKey]: { status: current.status, notes },
    }));
  }

  function handleSaveAttendance() {
    if (!selectedClassId || classStudents.length === 0) return;
    setFeedback(null);

    startTransition(async () => {
      const records = classStudents.map((s) => {
        const entry = currentAttendanceMap.get(s.id) ?? {
          status: "present" as AttendanceStatus,
          notes: "",
        };
        return {
          studentId: s.id,
          status: entry.status,
          notes: entry.notes || null,
        };
      });

      const res = await saveAttendanceBatchAction({
        classId: selectedClassId,
        date: attendanceDate,
        records,
      });
      setFeedback(res);
      if (res.ok) router.refresh();
    });
  }

  function handleSaveGrades() {
    if (!selectedClassId || !gradeSubjectId) {
      setFeedback({
        ok: false,
        message: "Pilih kelas dan mata pelajaran terlebih dahulu.",
      });
      return;
    }

    const filledRecords: Array<{
      studentId: string;
      score: number;
      notes: string | null;
    }> = [];

    for (const s of classStudents) {
      const key = `${selectedClassId}:${gradeSubjectId}:${gradeType}:${gradeTitle}:${gradeDate}:${s.id}`;
      const raw = gradeInputs[key]?.score?.trim();
      if (raw !== undefined && raw !== "") {
        const num = Number(raw);
        if (Number.isNaN(num)) {
          setFeedback({
            ok: false,
            message: `Nilai untuk ${s.fullName} harus berupa angka.`,
          });
          return;
        }
        filledRecords.push({
          studentId: s.id,
          score: num,
          notes: gradeInputs[key]?.notes?.trim() || null,
        });
      }
    }

    if (filledRecords.length === 0) {
      setFeedback({
        ok: false,
        message: "Isi minimal satu nilai siswa sebelum menyimpan.",
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await saveGradesBatchAction({
        classId: selectedClassId,
        subjectId: gradeSubjectId,
        assessmentType: gradeType,
        title: gradeTitle,
        maxScore: Number(gradeMaxScore) || 100,
        semester: gradeSemester,
        assessedAt: gradeDate,
        records: filledRecords,
      });
      setFeedback(res);
      if (res.ok) router.refresh();
    });
  }

  // Siapkan daftar penerima WA untuk modal (03B / 06B)
  const preparedAttendanceRecipients = useMemo(() => {
    if (waModalMode !== "attendance" || !activeClass) return [];

    const duplicateIds = new Set(
      data.waLogs
        .filter(
          (l) =>
            l.messageType === "attendance" &&
            l.referenceDate === attendanceDate &&
            l.status !== "failed"
        )
        .map((l) => l.studentId)
    );

    return prepareWaRecipientsPreview({
      students: classStudents.map((s) => {
        const att = currentAttendanceMap.get(s.id) ?? {
          status: "present" as AttendanceStatus,
          notes: "",
        };
        return {
          id: s.id,
          fullName: s.fullName,
          hasValidWa: s.hasValidWa,
          maskedWa: s.maskedWa,
          isAbsentOrNotPresent: att.status !== "present",
          messageBody: formatAttendanceWaMessage({
            parentName: s.parentName,
            studentName: s.fullName,
            className: activeClass.name,
            dateStr: attendanceDate,
            status: att.status,
            notes: att.notes,
            schoolName,
          }),
        };
      }),
      duplicateStudentIds: duplicateIds,
      preferNonPresentDefault: true,
    });
  }, [
    waModalMode,
    activeClass,
    data.waLogs,
    attendanceDate,
    classStudents,
    currentAttendanceMap,
    schoolName,
  ]);

  const preparedGradesRecipients = useMemo(() => {
    if (waModalMode !== "grades" || !activeClass) return [];

    const duplicateIds = new Set(
      data.waLogs
        .filter(
          (l) =>
            l.messageType === "grades" &&
            l.createdAt.slice(0, 10) === data.todayDate &&
            l.status !== "failed"
        )
        .map((l) => l.studentId)
    );

    const subjectName =
      data.subjects.find((sub) => sub.id === gradeSubjectId)?.name ??
      "Mata Pelajaran";
    const maxScoreNum = Number(gradeMaxScore) || 100;

    return prepareWaRecipientsPreview({
      students: classStudents.map((s) => {
        const key = `${selectedClassId}:${gradeSubjectId}:${gradeType}:${gradeTitle}:${gradeDate}:${s.id}`;
        const draftScore = gradeInputs[key]?.score?.trim();
        const studentSavedGrades = data.grades.filter(
          (g) =>
            g.studentId === s.id &&
            g.classId === selectedClassId &&
            (!gradeSubjectId || g.subjectId === gradeSubjectId) &&
            g.semester === gradeSemester
        );

        const items =
          draftScore !== undefined && draftScore !== ""
            ? [
                {
                  subjectName,
                  title: gradeTitle,
                  assessmentType: gradeType,
                  score: Number(draftScore) || 0,
                  maxScore: maxScoreNum,
                },
              ]
            : studentSavedGrades.slice(0, 5).map((g) => ({
                subjectName: g.subjectName,
                title: g.title,
                assessmentType: g.assessmentType,
                score: g.score,
                maxScore: g.maxScore,
              }));

        const finalItems =
          items.length > 0
            ? items
            : [
                {
                  subjectName,
                  title: gradeTitle,
                  assessmentType: gradeType,
                  score: 0,
                  maxScore: maxScoreNum,
                },
              ];

        return {
          id: s.id,
          fullName: s.fullName,
          hasValidWa: s.hasValidWa,
          maskedWa: s.maskedWa,
          messageBody: formatGradesWaMessage({
            parentName: s.parentName,
            studentName: s.fullName,
            className: activeClass.name,
            periodLabel: `Semester ${gradeSemester}`,
            items: finalItems,
            schoolName,
          }),
        };
      }),
      duplicateStudentIds: duplicateIds,
      preferNonPresentDefault: false,
    });
  }, [
    waModalMode,
    activeClass,
    data.waLogs,
    data.todayDate,
    data.subjects,
    data.grades,
    gradeSubjectId,
    gradeMaxScore,
    classStudents,
    selectedClassId,
    gradeType,
    gradeTitle,
    gradeDate,
    gradeInputs,
    gradeSemester,
    schoolName,
  ]);

  const preparedProgressRecipients = useMemo(() => {
    if (waModalMode !== "progress" || !progressWaDraft) return [];

    const duplicateIds = new Set(
      data.waLogs
        .filter(
          (l) =>
            l.messageType === "grades" &&
            l.createdAt.slice(0, 10) === data.todayDate &&
            l.status !== "failed"
        )
        .map((l) => l.studentId)
    );

    return prepareWaRecipientsPreview({
      students: progressWaDraft.students.map((summary) => ({
        id: summary.studentId,
        fullName: summary.fullName,
        hasValidWa: summary.hasValidWa,
        maskedWa: summary.maskedWa,
        messageBody: formatProgressSummaryWaMessage({
          summary,
          className: progressWaDraft.overview.className,
          academicYearName: progressWaDraft.overview.academicYearName,
          semester: progressWaDraft.overview.semester,
          schoolName: progressWaDraft.overview.schoolName,
        }),
      })),
      duplicateStudentIds: duplicateIds,
      preferNonPresentDefault: false,
    });
  }, [waModalMode, progressWaDraft, data.waLogs, data.todayDate]);

  function reloadClassProgress(params: {
    classId: string;
    semester: "all" | 1 | 2;
    kkmThreshold: number;
    unggulThreshold: number;
  }) {
    if (!params.classId) return;
    startProgressLoad(async () => {
      const res = await loadClassProgressAction(params);
      if (res.ok && res.data) {
        setProgressOverview(res.data);
      } else if (!res.ok) {
        setFeedback({ ok: false, message: res.message });
      }
    });
  }

  return (
    <div className="min-h-screen bg-canvas pb-28 text-text-primary">
      {/* Header Mobile-First */}
      <header className="sticky top-0 z-30 border-b border-default bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-3xl flex-col gap-2.5">
          {sandboxMode ? <SandboxBanner compact /> : null}

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-base font-semibold text-text-primary sm:text-[20px]">
                  Panel Guru Wali Kelas
                </h1>
                <Badge variant="info">{schoolName}</Badge>
              </div>
              <p className="truncate text-xs text-secondary">
                {teacherName} ({teacherEmail})
              </p>
            </div>

            <form action={logoutAction}>
              <Button
                type="submit"
                variant="outline"
                size="touch"
                aria-label="Keluar dari akun"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Keluar</span>
              </Button>
            </form>
          </div>

          {data.classes.length > 0 ? (
            <div className="flex items-center gap-2">
              <label
                htmlFor="guru-class-selector"
                className="shrink-0 text-xs font-semibold text-secondary"
              >
                Kelas Wali:
              </label>
              <select
                id="guru-class-selector"
                value={selectedClassId}
                onChange={(e) => {
                  const nextClassId = e.target.value;
                  setSelectedClassId(nextClassId);
                  reloadClassProgress({
                    classId: nextClassId,
                    semester: progressOverview?.semester ?? "all",
                    kkmThreshold: progressOverview?.kkmThreshold ?? 75,
                    unggulThreshold: progressOverview?.unggulThreshold ?? 85,
                  });
                }}
                className="h-11 flex-1 rounded-[8px] border border-default bg-surface px-3 text-sm font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              >
                {data.classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    Kelas {cls.name} ({cls.academicYearName}) •{" "}
                    {cls.studentCount} siswa
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 pt-4">
        {feedback ? (
          <div
            role="status"
            className={cn(
              "flex items-center justify-between gap-3 rounded-[12px] border border-default px-4 py-3 text-sm",
              feedback.ok
                ? "bg-successbg text-successtext"
                : "bg-dangerbg text-dangertext"
            )}
          >
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Tutup pesan status"
              className="rounded p-1 hover:bg-surface/40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {data.classes.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-base font-semibold text-text-primary">
                Anda belum ditugaskan sebagai wali kelas
              </p>
              <p className="mt-1 max-w-sm text-xs text-secondary">
                Hubungi Staf Tata Usaha (Admin TU) untuk menetapkan kelas wali pada akun Anda.
              </p>
            </CardContent>
          </Card>
        ) : null}

        {/* TAB 1: BERANDA GURU */}
        {data.classes.length > 0 && activeTab === "home" ? (
          <div className="animate-fade-slide-up space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Ringkasan Kelas {activeClass?.name}</CardTitle>
                <p className="text-xs text-secondary">
                  Tanggal aktif: {attendanceDate} (Asia/Jakarta)
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-[12px] border border-default bg-successbg/50 p-3">
                    <span className="text-xs font-semibold text-successtext">
                      HADIR
                    </span>
                    <p className="mt-1 text-[28px] font-semibold tabular-nums text-successtext">
                      {attendanceCounts.present}
                    </p>
                  </div>
                  <div className="rounded-[12px] border border-default bg-warningbg/60 p-3">
                    <span className="text-xs font-semibold text-warningtext">
                      SAKIT
                    </span>
                    <p className="mt-1 text-[28px] font-semibold tabular-nums text-warningtext">
                      {attendanceCounts.sick}
                    </p>
                  </div>
                  <div className="rounded-[12px] border border-default bg-infobg/60 p-3">
                    <span className="text-xs font-semibold text-infotext">
                      IZIN
                    </span>
                    <p className="mt-1 text-[28px] font-semibold tabular-nums text-infotext">
                      {attendanceCounts.permit}
                    </p>
                  </div>
                  <div className="rounded-[12px] border border-default bg-dangerbg/60 p-3">
                    <span className="text-xs font-semibold text-dangertext">
                      ALPA
                    </span>
                    <p className="mt-1 text-[28px] font-semibold tabular-nums text-dangertext">
                      {attendanceCounts.absent}
                    </p>
                  </div>
                </div>

                <div className="rounded-[12px] border border-default bg-subtle p-3.5 text-xs">
                  <p className="font-semibold text-text-primary">
                    Status Saluran WhatsApp Sekolah:{" "}
                    {data.whatsappGatewayEnabled ? (
                      <span className="text-successtext">
                        WA Gateway Aktif (Mode Sandbox) + Fallback wa.me
                      </span>
                    ) : (
                      <span className="text-brand-primary">
                        Fallback Gratis wa.me Siap Digunakan
                      </span>
                    )}
                  </p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <Button
                    type="button"
                    size="touch"
                    onClick={() => setActiveTab("attendance")}
                  >
                    <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                    Input Absensi Hari Ini
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="touch"
                    onClick={() => setActiveTab("grades")}
                  >
                    <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                    Input Nilai Siswa
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="touch"
                    onClick={() => setActiveTab("wa_logs")}
                  >
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    Riwayat Log WA
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : null}

        {/* TAB 2: ABSENSI HARIAN & REKAP (03A & 5.2) */}
        {data.classes.length > 0 && activeTab === "attendance" ? (
          <div className="animate-fade-slide-up space-y-4">
            <Card>
              <CardContent className="space-y-3 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex rounded-[8px] border border-default bg-subtle p-1">
                    {(
                      [
                        { id: "input", label: "Input Harian" },
                        { id: "recap", label: "Rekap Bulan Ini" },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setAttendanceSubView(mode.id)}
                        className={cn(
                          "min-h-[36px] rounded-[6px] px-3 text-xs font-semibold",
                          attendanceSubView === mode.id
                            ? "bg-surface text-brand-primary shadow-xs"
                            : "text-secondary"
                        )}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <a
                    href={`/api/guru/export?type=attendance&format=xlsx&classId=${selectedClassId}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-default bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-subtle"
                  >
                    <Download className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    Unduh Rekap .xlsx
                  </a>
                </div>

                {attendanceSubView === "input" ? (
                  <>
                    <div>
                      <label
                        htmlFor="attendance-date-picker"
                        className="mb-1 block text-xs font-semibold text-secondary"
                      >
                        Tanggal Absensi (Asia/Jakarta)
                      </label>
                      <Input
                        id="attendance-date-picker"
                        type="date"
                        value={attendanceDate}
                        onChange={(e) => setAttendanceDate(e.target.value)}
                        className="tabular-nums"
                      />
                    </div>

                    {/* Hitungan Cepat 4 Status */}
                    <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
                      <div className="rounded-[8px] bg-successbg px-2 py-2 text-successtext">
                        <p className="text-[11px] font-semibold">Hadir</p>
                        <p className="text-base font-semibold">
                          {attendanceCounts.present}
                        </p>
                      </div>
                      <div className="rounded-[8px] bg-warningbg px-2 py-2 text-warningtext">
                        <p className="text-[11px] font-semibold">Sakit</p>
                        <p className="text-base font-semibold">
                          {attendanceCounts.sick}
                        </p>
                      </div>
                      <div className="rounded-[8px] bg-infobg px-2 py-2 text-infotext">
                        <p className="text-[11px] font-semibold">Izin</p>
                        <p className="text-base font-semibold">
                          {attendanceCounts.permit}
                        </p>
                      </div>
                      <div className="rounded-[8px] bg-dangerbg px-2 py-2 text-dangertext">
                        <p className="text-[11px] font-semibold">Alpa</p>
                        <p className="text-base font-semibold">
                          {attendanceCounts.absent}
                        </p>
                      </div>
                    </div>
                  </>
                ) : null}
              </CardContent>
            </Card>

            {attendanceSubView === "input" ? (
              <div className="space-y-3">
                {classStudents.map((student) => {
                  const state = currentAttendanceMap.get(student.id) ?? {
                    status: "present" as AttendanceStatus,
                    notes: "",
                  };
                  return (
                    <Card key={student.id} className="rounded-[12px]">
                      <CardContent className="space-y-3 pt-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-text-primary">
                              {student.fullName}
                            </p>
                            <p className="text-xs tabular-nums text-secondary">
                              NIS {student.nis} • WA:{" "}
                              {student.hasValidWa ? student.maskedWa : "-"}
                            </p>
                          </div>

                          {/* 4 AttendanceChip >= 44x44px (R-03) */}
                          <div
                            role="group"
                            aria-label={`Status absensi ${student.fullName}`}
                            className="flex shrink-0 items-center gap-1.5"
                          >
                            {ATTENDANCE_CHIPS.map((chip) => {
                              const active = state.status === chip.status;
                              return (
                                <button
                                  key={chip.status}
                                  type="button"
                                  onClick={() =>
                                    setStudentAttendanceStatus(
                                      student.id,
                                      chip.status
                                    )
                                  }
                                  title={chip.label}
                                  aria-label={`${chip.label} untuk ${student.fullName}`}
                                  aria-pressed={active}
                                  className={cn(
                                    "flex h-11 w-11 items-center justify-center rounded-[8px] border text-sm font-semibold transition-all duration-150 ease-out active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                                    active
                                      ? chip.activeClass
                                      : "border-default bg-subtle text-secondary hover:bg-neutralbg"
                                  )}
                                >
                                  {chip.letter}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {state.status !== "present" ? (
                          <Input
                            value={state.notes}
                            onChange={(e) =>
                              setStudentAttendanceNotes(
                                student.id,
                                e.target.value
                              )
                            }
                            placeholder={`Catatan ${ATTENDANCE_LABEL_ID[state.status]} (opsional)...`}
                            aria-label={`Catatan ketidakhadiran ${student.fullName}`}
                          />
                        ) : null}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle>Rekap Kehadiran Bulan Ini</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs sm:text-sm">
                      <thead className="border-y border-default bg-subtle text-secondary">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Siswa</th>
                          <th className="px-3 py-3 text-right font-semibold">H</th>
                          <th className="px-3 py-3 text-right font-semibold">S</th>
                          <th className="px-3 py-3 text-right font-semibold">I</th>
                          <th className="px-3 py-3 text-right font-semibold">A</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default tabular-nums">
                        {attendanceMonthlyRecap.map((row) => (
                          <tr key={row.student.id}>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-text-primary">
                                {row.student.fullName}
                              </p>
                              <p className="text-xs text-secondary">
                                {row.student.nis}
                              </p>
                            </td>
                            <td className="px-3 py-3 text-right text-successtext">
                              {row.present}
                            </td>
                            <td className="px-3 py-3 text-right text-warningtext">
                              {row.sick}
                            </td>
                            <td className="px-3 py-3 text-right text-infotext">
                              {row.permit}
                            </td>
                            <td className="px-3 py-3 text-right font-semibold text-dangertext">
                              {row.absent}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        ) : null}

        {/* TAB 3: INPUT NILAI & REKAP (06A & 6.2) */}
        {data.classes.length > 0 && activeTab === "grades" ? (
          <div className="animate-fade-slide-up space-y-4">
            <Card>
              <CardContent className="space-y-3 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex rounded-[8px] border border-default bg-subtle p-1">
                    {(
                      [
                        { id: "input", label: "Input Nilai" },
                        { id: "recap", label: "Rekap Nilai" },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setGradeSubView(mode.id)}
                        className={cn(
                          "min-h-[36px] rounded-[6px] px-3 text-xs font-semibold",
                          gradeSubView === mode.id
                            ? "bg-surface text-brand-primary shadow-xs"
                            : "text-secondary"
                        )}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <a
                    href={`/api/guru/export?type=grades&format=xlsx&classId=${selectedClassId}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-default bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-subtle"
                  >
                    <Download className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    Unduh Nilai .xlsx
                  </a>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-secondary">
                      Mata Pelajaran
                    </label>
                    <select
                      value={gradeSubjectId}
                      onChange={(e) => setGradeSubjectId(e.target.value)}
                      className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary"
                    >
                      <option value="">Pilih mapel</option>
                      {data.subjects.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name} {sub.code ? `(${sub.code})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-secondary">
                      Jenis Penilaian & Semester
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={gradeType}
                        onChange={(e) =>
                          setGradeType(e.target.value as AssessmentType)
                        }
                        className="h-11 rounded-[8px] border border-default bg-surface px-2.5 text-sm text-text-primary"
                      >
                        <option value="assignment">Tugas</option>
                        <option value="quiz">Ulangan</option>
                        <option value="exam">Ujian (UTS/UAS)</option>
                      </select>
                      <select
                        value={gradeSemester}
                        onChange={(e) =>
                          setGradeSemester(Number(e.target.value) === 2 ? 2 : 1)
                        }
                        className="h-11 rounded-[8px] border border-default bg-surface px-2.5 text-sm text-text-primary"
                      >
                        <option value={1}>Semester 1</option>
                        <option value={2}>Semester 2</option>
                      </select>
                    </div>
                  </div>
                </div>

                {gradeSubView === "input" ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-secondary">
                        Judul Penilaian
                      </label>
                      <Input
                        value={gradeTitle}
                        onChange={(e) => setGradeTitle(e.target.value)}
                        placeholder="Misal: Ulangan Bab 3"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-secondary">
                          Tanggal
                        </label>
                        <Input
                          type="date"
                          value={gradeDate}
                          onChange={(e) => setGradeDate(e.target.value)}
                          className="tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-secondary">
                          Maks
                        </label>
                        <Input
                          type="number"
                          min={1}
                          max={100}
                          value={gradeMaxScore}
                          onChange={(e) => setGradeMaxScore(e.target.value)}
                          className="tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            {gradeSubView === "input" ? (
              <div className="space-y-3">
                {classStudents.map((student) => {
                  const key = `${selectedClassId}:${gradeSubjectId}:${gradeType}:${gradeTitle}:${gradeDate}:${student.id}`;
                  const val = gradeInputs[key] ?? { score: "", notes: "" };
                  return (
                    <Card key={student.id} className="rounded-[12px]">
                      <CardContent className="space-y-2.5 pt-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-text-primary">
                              {student.fullName}
                            </p>
                            <p className="text-xs tabular-nums text-secondary">
                              NIS {student.nis} • WA:{" "}
                              {student.hasValidWa ? student.maskedWa : "-"}
                            </p>
                          </div>

                          <div className="w-28 shrink-0">
                            <Input
                              type="number"
                              min={0}
                              max={Number(gradeMaxScore) || 100}
                              step="0.5"
                              placeholder="0-100"
                              aria-label={`Nilai ${student.fullName}`}
                              value={val.score}
                              onChange={(e) =>
                                setGradeInputs((prev) => ({
                                  ...prev,
                                  [key]: { ...val, score: e.target.value },
                                }))
                              }
                              className="text-right font-semibold tabular-nums"
                            />
                          </div>
                        </div>

                        <Input
                          placeholder="Catatan singkat guru (opsional)..."
                          value={val.notes}
                          onChange={(e) =>
                            setGradeInputs((prev) => ({
                              ...prev,
                              [key]: { ...val, notes: e.target.value },
                            }))
                          }
                        />
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle>Riwayat Nilai Tersimpan</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {gradeMonthlyRecap.length === 0 ? (
                    <div className="px-6 py-10 text-center text-sm text-secondary">
                      Belum ada nilai tersimpan untuk filter ini.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs sm:text-sm">
                        <thead className="border-y border-default bg-subtle text-secondary">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Siswa</th>
                            <th className="px-4 py-3 font-semibold">Penilaian</th>
                            <th className="px-4 py-3 text-right font-semibold">
                              Nilai
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default tabular-nums">
                          {gradeMonthlyRecap.map((g) => (
                            <tr key={g.id}>
                              <td className="px-4 py-3">
                                <p className="font-semibold text-text-primary">
                                  {g.studentName}
                                </p>
                                <p className="text-xs text-secondary">
                                  {g.subjectName} • {g.assessedAt}
                                </p>
                              </td>
                              <td className="px-4 py-3 text-xs text-secondary">
                                {ASSESSMENT_LABEL_ID[g.assessmentType]} •{" "}
                                {g.title} (Smt {g.semester})
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-brand-primary">
                                {g.score}/{g.maxScore}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        ) : null}

        {/* TAB 4: STATISTIK & RANGKUMAN PERKEMBANGAN SISWA */}
        {data.classes.length > 0 && activeTab === "progress" ? (
          <StudentProgressPanel
            overview={progressOverview}
            isLoading={isProgressLoading}
            onReload={(params) =>
              reloadClassProgress({
                classId: selectedClassId,
                ...params,
              })
            }
            onSendWaSingle={(student, overview) => {
              setProgressWaDraft({ students: [student], overview });
              setWaModalMode("progress");
            }}
            onSendWaBatch={(students, overview) => {
              setProgressWaDraft({ students, overview });
              setWaModalMode("progress");
            }}
          />
        ) : null}

        {/* TAB 5: LOG WA WALI MURID (6.7) */}
        {activeTab === "wa_logs" ? (
          <Card className="animate-fade-slide-up">
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Riwayat Pengiriman WhatsApp</CardTitle>
                  <p className="mt-1 text-xs text-secondary">
                    Nomor wali murid dimasking untuk menjaga privasi data siswa
                  </p>
                </div>
                <Badge variant="neutral" className="tabular-nums">
                  {filteredWaLogs.length} log
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={waTypeFilter}
                  onChange={(e) =>
                    setWaTypeFilter(
                      e.target.value as "all" | "attendance" | "grades"
                    )
                  }
                  aria-label="Filter jenis laporan WA"
                  className="h-11 rounded-[8px] border border-default bg-surface px-3 text-xs font-semibold text-text-primary"
                >
                  <option value="all">Semua Jenis Laporan</option>
                  <option value="attendance">Laporan Absensi</option>
                  <option value="grades">Laporan Nilai</option>
                </select>
                <select
                  value={waStatusFilter}
                  onChange={(e) => setWaStatusFilter(e.target.value)}
                  aria-label="Filter status log WA"
                  className="h-11 rounded-[8px] border border-default bg-surface px-3 text-xs font-semibold text-text-primary"
                >
                  <option value="all">Semua Status</option>
                  <option value="sent">Terkirim (Sandbox)</option>
                  <option value="link_generated">Link wa.me Dibuat</option>
                  <option value="manual_sent">Terkirim Manual</option>
                  <option value="failed">Gagal</option>
                </select>
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {filteredWaLogs.length === 0 ? (
                <div className="py-10 text-center text-sm text-secondary">
                  Belum ada riwayat pengiriman WhatsApp pada filter ini.
                </div>
              ) : (
                filteredWaLogs.map((log) => {
                  const badge = WA_STATUS_BADGE[log.status];
                  return (
                    <div
                      key={log.id}
                      className="space-y-2 rounded-[12px] border border-default bg-subtle p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-text-primary">
                            {log.studentName}
                          </p>
                          <p className="tabular-nums text-secondary">
                            Tujuan: {log.maskedRecipient} •{" "}
                            {log.messageType === "attendance"
                              ? "Absensi"
                              : "Nilai"}{" "}
                            •{" "}
                            {log.channel === "gateway"
                              ? `Gateway (${log.mode})`
                              : "Fallback wa.me"}
                          </p>
                        </div>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </div>

                      <p className="whitespace-pre-line rounded-[8px] border border-default bg-surface p-2.5 text-xs text-text-primary">
                        {log.messagePreview}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="tabular-nums text-secondary">
                          {formatTanggalJakarta(log.sentAt ?? log.createdAt)}
                        </span>

                        {log.channel === "wa_me" &&
                        log.status === "link_generated" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="touch"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                const res = await markWaLogManualSentAction(
                                  log.id
                                );
                                setFeedback(res);
                                if (res.ok) router.refresh();
                              })
                            }
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            Tandai Terkirim
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        ) : null}
      </main>

      {/* Sticky Action Bar untuk Tab Absensi & Nilai (>= 44px) */}
      {data.classes.length > 0 &&
      ((activeTab === "attendance" && attendanceSubView === "input") ||
        (activeTab === "grades" && gradeSubView === "input")) ? (
        <div className="fixed bottom-16 left-0 right-0 z-30 border-t border-default bg-surface/95 px-4 py-2.5 backdrop-blur">
          <div className="mx-auto flex max-w-3xl gap-2">
            {activeTab === "attendance" ? (
              <>
                <Button
                  type="button"
                  size="touch"
                  className="flex-1"
                  disabled={isPending || classStudents.length === 0}
                  onClick={handleSaveAttendance}
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {isPending ? "Menyimpan..." : "Simpan Absensi"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="touch"
                  className="flex-1"
                  disabled={isPending || classStudents.length === 0}
                  onClick={() => setWaModalMode("attendance")}
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Kirim Laporan WA
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="touch"
                  className="flex-1"
                  disabled={isPending || classStudents.length === 0}
                  onClick={handleSaveGrades}
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {isPending ? "Menyimpan..." : "Simpan Nilai"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="touch"
                  className="flex-1"
                  disabled={isPending || classStudents.length === 0}
                  onClick={() => setWaModalMode("grades")}
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Kirim WA Nilai
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* Bottom Navigation Bar Mobile-First (>= 44px touch targets) */}
      <nav
        aria-label="Navigasi Panel Guru"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-default bg-surface"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          {(
            [
              { id: "home", label: "Beranda", icon: Home },
              { id: "attendance", label: "Absensi", icon: CalendarCheck },
              { id: "grades", label: "Nilai", icon: BookOpenCheck },
              { id: "progress", label: "Statistik", icon: TrendingUp },
              { id: "wa_logs", label: "Log WA", icon: MessageSquare },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setFeedback(null);
                  if (item.id === "progress" && selectedClassId) {
                    reloadClassProgress({
                      classId: selectedClassId,
                      semester: progressOverview?.semester ?? "all",
                      kkmThreshold: progressOverview?.kkmThreshold ?? 75,
                      unggulThreshold: progressOverview?.unggulThreshold ?? 85,
                    });
                  }
                }}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-colors sm:px-2 sm:text-xs",
                  active
                    ? "bg-soft/60 text-brand-primary"
                    : "text-secondary hover:bg-subtle"
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal Pratinjau & Kirim WA (03B & 06B) */}
      {waModalMode === "attendance" ? (
        <WaDispatchModal
          key={`wa-att-${selectedClassId}-${attendanceDate}`}
          open
          onClose={() => setWaModalMode(null)}
          title="Kirim Laporan Absensi ke WA Wali"
          subtitle={`Kelas ${activeClass?.name ?? ""} • Tanggal ${attendanceDate}`}
          messageType="attendance"
          classId={selectedClassId}
          referenceDate={attendanceDate}
          whatsappGatewayEnabled={data.whatsappGatewayEnabled}
          sandboxMode={sandboxMode}
          initialRecipients={preparedAttendanceRecipients}
          onDoneFeedback={(msg, ok) => setFeedback({ ok, message: msg })}
        />
      ) : null}

      {waModalMode === "grades" ? (
        <WaDispatchModal
          key={`wa-grade-${selectedClassId}-${gradeSubjectId}-${gradeType}-${gradeTitle}`}
          open
          onClose={() => setWaModalMode(null)}
          title="Kirim Ringkasan Nilai ke WA Wali"
          subtitle={`Kelas ${activeClass?.name ?? ""} • Semester ${gradeSemester}`}
          messageType="grades"
          classId={selectedClassId}
          referenceDate={null}
          whatsappGatewayEnabled={data.whatsappGatewayEnabled}
          sandboxMode={sandboxMode}
          initialRecipients={preparedGradesRecipients}
          onDoneFeedback={(msg, ok) => setFeedback({ ok, message: msg })}
        />
      ) : null}

      {waModalMode === "progress" && progressWaDraft ? (
        <WaDispatchModal
          key={`wa-progress-${progressWaDraft.overview.classId}-${progressWaDraft.students.map((s) => s.studentId).join("-")}`}
          open
          onClose={() => setWaModalMode(null)}
          title="Kirim Rangkuman Perkembangan ke WA Wali"
          subtitle={`Kelas ${progressWaDraft.overview.className} • ${progressWaDraft.students.length} siswa`}
          messageType="grades"
          classId={progressWaDraft.overview.classId}
          referenceDate={null}
          whatsappGatewayEnabled={data.whatsappGatewayEnabled}
          sandboxMode={sandboxMode}
          initialRecipients={preparedProgressRecipients}
          onDoneFeedback={(msg, ok) => setFeedback({ ok, message: msg })}
        />
      ) : null}
    </div>
  );
}
