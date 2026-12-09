"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  ChevronRight,
  RefreshCw,
  Search,
  Send,
  TrendingUp,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  formatScoreId,
  PROGRESS_TIER_LABEL_ID,
  type ClassProgressOverview,
  type ProgressTier,
  type StudentProgressSummary,
} from "@/lib/teacher/progress";
import { cn } from "@/lib/utils";

interface StudentProgressPanelProps {
  overview: ClassProgressOverview | null;
  isLoading: boolean;
  onReload: (params: {
    semester: "all" | 1 | 2;
    kkmThreshold: number;
    unggulThreshold: number;
  }) => void;
  onSendWaSingle: (
    student: StudentProgressSummary,
    overview: ClassProgressOverview
  ) => void;
  onSendWaBatch: (
    students: StudentProgressSummary[],
    overview: ClassProgressOverview
  ) => void;
}

const TIER_BADGE_VARIANT: Record<ProgressTier, "success" | "info" | "warning"> = {
  unggul: "success",
  tuntas: "info",
  perlu_dikembangkan: "warning",
};

const TIER_BAR_COLOR: Record<ProgressTier, string> = {
  unggul: "bg-successtext",
  tuntas: "bg-brand-primary",
  perlu_dikembangkan: "bg-warningtext",
};

export function StudentProgressPanel({
  overview,
  isLoading,
  onReload,
  onSendWaSingle,
  onSendWaBatch,
}: StudentProgressPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [semesterDraft, setSemesterDraft] = useState<"all" | 1 | 2>(
    overview?.semester ?? "all"
  );
  const [kkmDraft, setKkmDraft] = useState(String(overview?.kkmThreshold ?? 75));
  const [unggulDraft, setUnggulDraft] = useState(
    String(overview?.unggulThreshold ?? 85)
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    null
  );

  const selectedStudent = useMemo(
    () =>
      overview?.students.find((s) => s.studentId === selectedStudentId) ?? null,
    [overview, selectedStudentId]
  );

  useEffect(() => {
    if (!selectedStudent) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSelectedStudentId(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedStudent]);

  const filteredStudents = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return overview.students;
    return overview.students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q)
    );
  }, [overview, searchQuery]);

  function applyFilters(nextSemester: "all" | 1 | 2 = semesterDraft) {
    const kkm = Math.max(1, Math.min(100, Number(kkmDraft) || 75));
    const unggul = Math.max(kkm, Math.min(100, Number(unggulDraft) || 85));
    setKkmDraft(String(kkm));
    setUnggulDraft(String(unggul));
    setSemesterDraft(nextSemester);
    onReload({
      semester: nextSemester,
      kkmThreshold: kkm,
      unggulThreshold: unggul,
    });
  }

  return (
    <div className="animate-fade-slide-up space-y-4">
      <Card>
        <CardHeader className="space-y-3 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Statistik & Perkembangan per Siswa</CardTitle>
              <p className="mt-1 text-xs text-secondary">
                Rangkuman otomatis keunggulan dan area pengembangan berbasis nilai serta kehadiran
              </p>
            </div>
            {overview ? (
              <Badge variant="neutral" className="tabular-nums">
                {overview.students.length} siswa
              </Badge>
            ) : null}
          </div>

          {/* Filter Semester */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Filter semester"
              className="flex rounded-[8px] border border-default bg-subtle p-1"
            >
              {(
                [
                  { value: "all", label: "Semua" },
                  { value: 1, label: "Semester 1" },
                  { value: 2, label: "Semester 2" },
                ] as const
              ).map((opt) => (
                <button
                  key={String(opt.value)}
                  type="button"
                  disabled={isLoading}
                  onClick={() => applyFilters(opt.value)}
                  className={cn(
                    "min-h-[38px] rounded-[6px] px-3 text-xs font-semibold transition-colors",
                    semesterDraft === opt.value
                      ? "bg-surface text-brand-primary shadow-xs"
                      : "text-secondary hover:text-text-primary"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-secondary">
                <span>KKM</span>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={kkmDraft}
                  onChange={(e) => setKkmDraft(e.target.value)}
                  aria-label="Batas nilai tuntas KKM"
                  className="h-10 w-16 px-2 text-center tabular-nums"
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-secondary">
                <span>Unggul</span>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={unggulDraft}
                  onChange={(e) => setUnggulDraft(e.target.value)}
                  aria-label="Batas nilai unggul"
                  className="h-10 w-16 px-2 text-center tabular-nums"
                />
              </label>
              <Button
                type="button"
                variant="outline"
                size="touch"
                disabled={isLoading}
                onClick={() => applyFilters()}
              >
                <RefreshCw
                  className={cn("h-4 w-4", isLoading && "animate-spin")}
                  aria-hidden="true"
                />
                Terapkan
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama atau NIS siswa..."
                aria-label="Cari perkembangan siswa"
                className="pl-9"
              />
            </div>

            {overview && overview.students.length > 0 ? (
              <Button
                type="button"
                variant="secondary"
                size="touch"
                disabled={isLoading}
                onClick={() => onSendWaBatch(overview.students, overview)}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Kirim Massal (1 Kelas)
              </Button>
            ) : null}
          </div>
        </CardHeader>
      </Card>

      {/* Daftar Kartu Statistik Siswa */}
      {!overview || filteredStudents.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-[12px] border border-default bg-subtle text-secondary">
              <TrendingUp className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-semibold text-text-primary">
              {isLoading
                ? "Memuat statistik perkembangan siswa..."
                : "Tidak ada data siswa yang cocok"}
            </p>
            <p className="mt-1 max-w-sm text-xs text-secondary">
              Pastikan kelas wali memiliki siswa aktif atau ubah kata kunci pencarian.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredStudents.map((student) => (
            <Card key={student.studentId} className="rounded-[12px]">
              <CardContent className="space-y-3 pt-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text-primary">
                      {student.fullName}
                    </p>
                    <p className="text-xs tabular-nums text-secondary">
                      NIS {student.nis} • WA:{" "}
                      {student.hasValidWa ? student.maskedWa : "-"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                    <Badge
                      variant={
                        student.attendance.tier === "unggul"
                          ? "success"
                          : student.attendance.tier === "perlu_perhatian"
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {student.attendance.attendanceRatePct !== null
                        ? `Hadir ${student.attendance.attendanceRatePct}%`
                        : "Belum ada absensi"}
                    </Badge>
                    <Badge variant="info">
                      {student.overallAverage !== null
                        ? `Rata-rata ${formatScoreId(student.overallAverage)}`
                        : "Belum ada nilai"}
                    </Badge>
                  </div>
                </div>

                {/* Ringkasan Hitungan Kategori Mapel */}
                {student.subjects.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 text-xs tabular-nums">
                    <Badge variant="success">
                      {student.counts.unggul} Unggul
                    </Badge>
                    <Badge variant="info">
                      {student.counts.tuntas} Tuntas
                    </Badge>
                    <Badge
                      variant={
                        student.counts.perluDikembangkan > 0
                          ? "warning"
                          : "neutral"
                      }
                    >
                      {student.counts.perluDikembangkan} Perlu Dikembangkan
                    </Badge>
                  </div>
                ) : null}

                <div className="rounded-[8px] border border-default bg-subtle p-3 text-xs leading-relaxed text-text-primary">
                  <p>{student.strengths[0]}</p>
                  {student.developmentAreas[0] ? (
                    <p className="mt-1 text-secondary">
                      {student.developmentAreas[0]}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="touch"
                    onClick={() => setSelectedStudentId(student.studentId)}
                  >
                    <span>Lihat Detail</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="touch"
                    onClick={() => onSendWaSingle(student, overview)}
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Kirim Rangkuman WA
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Drawer Detail Statistik & Rangkuman Siswa */}
      {selectedStudent && overview ? (
        <div
          className="animate-backdrop-fade fixed inset-0 z-50 flex justify-end bg-text-primary/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-progress-drawer-title"
        >
          <div className="animate-drawer-slide flex h-full w-full max-w-lg flex-col border-l border-default bg-surface shadow-[0_4px_16px_rgba(15,23,42,0.08)]">
            <div className="flex items-start justify-between gap-3 border-b border-default px-5 py-4">
              <div>
                <h2
                  id="student-progress-drawer-title"
                  className="text-base font-semibold text-text-primary"
                >
                  {selectedStudent.fullName}
                </h2>
                <p className="mt-0.5 text-xs tabular-nums text-secondary">
                  NIS {selectedStudent.nis} • Kelas {overview.className} • WA:{" "}
                  {selectedStudent.hasValidWa ? selectedStudent.maskedWa : "-"}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="touch"
                onClick={() => setSelectedStudentId(null)}
                aria-label="Tutup detail perkembangan siswa"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Kehadiran */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
                    Rekap Kehadiran
                  </h3>
                  <span className="text-xs font-semibold tabular-nums text-text-primary">
                    {selectedStudent.attendance.attendanceRatePct !== null
                      ? `${selectedStudent.attendance.attendanceRatePct}% Hadir`
                      : "Belum ada catatan"}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
                  <div className="rounded-[8px] bg-successbg px-2 py-2 text-successtext">
                    <p className="text-[11px] font-semibold">Hadir</p>
                    <p className="text-base font-semibold">
                      {selectedStudent.attendance.present}
                    </p>
                  </div>
                  <div className="rounded-[8px] bg-warningbg px-2 py-2 text-warningtext">
                    <p className="text-[11px] font-semibold">Sakit</p>
                    <p className="text-base font-semibold">
                      {selectedStudent.attendance.sick}
                    </p>
                  </div>
                  <div className="rounded-[8px] bg-infobg px-2 py-2 text-infotext">
                    <p className="text-[11px] font-semibold">Izin</p>
                    <p className="text-base font-semibold">
                      {selectedStudent.attendance.permit}
                    </p>
                  </div>
                  <div className="rounded-[8px] bg-dangerbg px-2 py-2 text-dangertext">
                    <p className="text-[11px] font-semibold">Alpa</p>
                    <p className="text-base font-semibold">
                      {selectedStudent.attendance.absent}
                    </p>
                  </div>
                </div>
              </div>

              {/* Statistik Nilai per Mata Pelajaran */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
                    Nilai per Mata Pelajaran (KKM {overview.kkmThreshold})
                  </h3>
                  {selectedStudent.overallAverage !== null ? (
                    <span className="text-xs font-semibold tabular-nums text-brand-primary">
                      Rata-rata {formatScoreId(selectedStudent.overallAverage)}
                    </span>
                  ) : null}
                </div>

                {selectedStudent.subjects.length === 0 ? (
                  <div className="rounded-[12px] border border-default bg-subtle p-4 text-xs text-secondary">
                    Belum ada nilai mata pelajaran tercatat pada periode terpilih.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {selectedStudent.subjects.map((sub) => (
                      <div
                        key={sub.subjectId}
                        className="space-y-1.5 rounded-[12px] border border-default bg-subtle p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-text-primary">
                              {sub.subjectName}
                            </p>
                            <p className="text-[11px] tabular-nums text-secondary">
                              {sub.assessmentCount} penilaian • Min{" "}
                              {formatScoreId(sub.lowestScore)} / Maks{" "}
                              {formatScoreId(sub.highestScore)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 tabular-nums">
                            <span className="text-sm font-semibold text-text-primary">
                              {formatScoreId(sub.averageScore)}
                            </span>
                            <Badge variant={TIER_BADGE_VARIANT[sub.tier]}>
                              {PROGRESS_TIER_LABEL_ID[sub.tier]}
                            </Badge>
                          </div>
                        </div>

                        <div className="h-2 w-full overflow-hidden rounded-full bg-neutralbg">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all duration-300 ease-out",
                              TIER_BAR_COLOR[sub.tier]
                            )}
                            style={{
                              width: `${Math.max(4, Math.min(100, sub.averageScore))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Narasi Otomatis Keunggulan & Area Dikembangkan */}
              <div className="space-y-3">
                <div className="rounded-[12px] border border-default bg-successbg/40 p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-successtext">
                    <Award className="h-4 w-4" aria-hidden="true" />
                    <span>Keunggulan Siswa</span>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-text-primary">
                    {selectedStudent.strengths.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>
                </div>

                {selectedStudent.developmentAreas.length > 0 ? (
                  <div className="rounded-[12px] border border-default bg-warningbg/50 p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-warningtext">
                      <AlertCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Area yang Perlu Dikembangkan</span>
                    </div>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-text-primary">
                      {selectedStudent.developmentAreas.map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-default bg-subtle px-5 py-4">
              <Button
                type="button"
                variant="outline"
                size="touch"
                onClick={() => setSelectedStudentId(null)}
              >
                Tutup
              </Button>
              <Button
                type="button"
                size="touch"
                onClick={() => onSendWaSingle(selectedStudent, overview)}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Kirim Rangkuman ke WA Wali
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
