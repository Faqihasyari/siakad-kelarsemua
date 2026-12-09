"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Calendar,
  FileSpreadsheet,
  GraduationCap,
  LogOut,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { type TuWorkspaceData } from "@/lib/tu";
import { cn } from "@/lib/utils";
import { deleteStudentAction, upsertStudentAction } from "./actions";
import { ImportExcelDrawer } from "./import-excel-drawer";
import { MasterDataTabs } from "./master-data-tabs";

type TuTab = "students" | "classes" | "subjects" | "academic_years" | "staff";
type StudentStatusFilter = "all" | "active" | "graduated" | "inactive";

interface TuClientProps {
  schoolName: string;
  adminName: string;
  adminEmail: string;
  subscriptionStatus: string;
  sandboxMode: boolean;
  data: TuWorkspaceData;
}

const NAV_ITEMS: Array<{
  id: TuTab;
  label: string;
  icon: typeof Users;
}> = [
  { id: "students", label: "Data Siswa", icon: Users },
  { id: "classes", label: "Kelas & Kenaikan", icon: GraduationCap },
  { id: "subjects", label: "Mata Pelajaran", icon: BookOpen },
  { id: "academic_years", label: "Tahun Ajaran", icon: Calendar },
  { id: "staff", label: "Staf & Guru", icon: UserCog },
];

const STUDENT_STATUS_BADGE: Record<
  "active" | "graduated" | "inactive",
  { label: string; variant: "success" | "info" | "neutral" }
> = {
  active: { label: "Aktif", variant: "success" },
  graduated: { label: "Lulus", variant: "info" },
  inactive: { label: "Nonaktif", variant: "neutral" },
};

export function TuClient({
  schoolName,
  adminName,
  adminEmail,
  subscriptionStatus,
  sandboxMode,
  data,
}: TuClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TuTab>("students");
  const [searchQuery, setSearchQuery] = useState("");
  const [classFilter, setClassFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StudentStatusFilter>("all");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  // State Modal Import Excel
  const [isImportOpen, setIsImportOpen] = useState(false);

  // State Modal Tambah / Edit Siswa
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | undefined>(
    undefined
  );
  const [formNis, setFormNis] = useState("");
  const [formFullName, setFormFullName] = useState("");
  const [formClassId, setFormClassId] = useState(data.classes[0]?.id ?? "");
  const [formParentName, setFormParentName] = useState("");
  const [formParentWa, setFormParentWa] = useState("");
  const [formStatus, setFormStatus] = useState<
    "active" | "graduated" | "inactive"
  >("active");

  useEffect(() => {
    if (!isStudentModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsStudentModalOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isStudentModalOpen]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.students.filter((s) => {
      if (classFilter !== "all" && s.classId !== classFilter) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.nis.toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        (s.parentName?.toLowerCase().includes(q) ?? false) ||
        (s.parentWaNumber?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data.students, classFilter, statusFilter, searchQuery]);

  const missingWaCount = useMemo(
    () =>
      data.students.filter(
        (s) => s.status === "active" && !s.parentWaNumber
      ).length,
    [data.students]
  );

  const activeYearName =
    data.academicYears.find((y) => y.isActive)?.name ?? "Belum diset";

  const quotaRatio =
    data.quota.maxStudents > 0
      ? Math.min(
          100,
          Math.round((data.quota.activeStudents / data.quota.maxStudents) * 100)
        )
      : 0;

  function openCreateStudentModal() {
    setEditingStudentId(undefined);
    setFormNis("");
    setFormFullName("");
    setFormClassId(
      classFilter !== "all" ? classFilter : (data.classes[0]?.id ?? "")
    );
    setFormParentName("");
    setFormParentWa("");
    setFormStatus("active");
    setIsStudentModalOpen(true);
  }

  function openEditStudentModal(student: TuWorkspaceData["students"][number]) {
    setEditingStudentId(student.id);
    setFormNis(student.nis);
    setFormFullName(student.fullName);
    setFormClassId(student.classId);
    setFormParentName(student.parentName ?? "");
    setFormParentWa(student.parentWaNumber ?? "");
    setFormStatus(student.status);
    setIsStudentModalOpen(true);
  }

  function handleSaveStudent(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertStudentAction({
        id: editingStudentId,
        nis: formNis,
        fullName: formFullName,
        classId: formClassId,
        parentName: formParentName || null,
        parentWaNumber: formParentWa || null,
        status: formStatus,
      });
      setFeedback(res);
      if (res.ok) {
        setIsStudentModalOpen(false);
        router.refresh();
      }
    });
  }

  function handleDeleteStudent(studentId: string, fullName: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteStudentAction(studentId);
      setFeedback({
        ok: res.ok,
        message: res.ok ? `Siswa ${fullName} berhasil dihapus.` : res.message,
      });
      if (res.ok) {
        router.refresh();
      }
    });
  }

  return (
    <div className="flex min-h-screen bg-canvas text-text-primary">
      {/* Slim Icon-Only Sidebar (72px, 05 - Admin TU) */}
      <aside className="hidden w-[72px] shrink-0 flex-col items-center justify-between border-r border-default bg-surface py-5 md:flex">
        <div className="flex flex-col items-center gap-6">
          <div
            title={`${schoolName} • Panel Tata Usaha`}
            className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-brand-primary text-sm font-semibold text-surface"
          >
            TU
          </div>

          <nav aria-label="Navigasi Admin TU" className="flex flex-col gap-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setFeedback(null);
                  }}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                    isActive
                      ? "bg-soft text-brand-primary"
                      : "text-secondary hover:bg-subtle hover:text-text-primary"
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </button>
              );
            })}
          </nav>
        </div>

        <form action={logoutAction}>
          <button
            type="submit"
            title="Keluar dari akun"
            aria-label="Keluar dari akun"
            className="flex h-11 w-11 items-center justify-center rounded-[8px] text-secondary transition-colors hover:bg-dangerbg hover:text-dangertext focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
          </button>
        </form>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="border-b border-default bg-surface px-4 py-4 md:px-8">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[20px] font-semibold text-text-primary">
                  Admin TU & Master Data Akademik
                </h1>
                <Badge variant="info">{schoolName}</Badge>
                <Badge variant="neutral">Status: {subscriptionStatus}</Badge>
              </div>
              <p className="text-xs text-secondary">
                {adminName} ({adminEmail}) • Tahun ajaran aktif:{" "}
                <span className="font-semibold text-text-primary tabular-nums">
                  {activeYearName}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="touch"
                onClick={() => setIsImportOpen(true)}
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                Import Siswa via Excel
              </Button>
              <Button type="button" size="touch" onClick={openCreateStudentModal}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Siswa
              </Button>
              <form action={logoutAction} className="md:hidden">
                <Button type="submit" variant="outline" size="touch">
                  Keluar
                </Button>
              </form>
            </div>
          </div>

          {/* Mobile Tab Nav */}
          <nav
            aria-label="Menu Admin TU Mobile"
            className="mx-auto mt-3 flex max-w-7xl gap-2 overflow-x-auto pb-1 md:hidden"
          >
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setFeedback(null);
                }}
                className={cn(
                  "min-h-[44px] shrink-0 rounded-[8px] px-3 text-xs font-semibold",
                  activeTab === item.id
                    ? "bg-soft text-brand-primary"
                    : "border border-default bg-surface text-secondary"
                )}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 md:px-8">
          {sandboxMode ? <SandboxBanner /> : null}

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

          {/* KPI Strip */}
          <section
            aria-label="Ringkasan Master Data Sekolah"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <Card>
              <CardHeader className="pb-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
                  KUOTA SISWA AKTIF
                </span>
                <CardTitle className="text-[28px] tabular-nums">
                  {data.quota.activeStudents}{" "}
                  <span className="text-sm font-normal text-secondary">
                    / {data.quota.maxStudents}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-chartsoft">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      quotaRatio >= 95 ? "bg-dangertext" : "bg-brand-primary"
                    )}
                    style={{ width: `${quotaRatio}%` }}
                  />
                </div>
                <p className="text-xs tabular-nums text-secondary">
                  Terpakai {quotaRatio}% dari batas paket
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
                  WA WALI BELUM TERISI
                </span>
                <CardTitle className="text-[28px] tabular-nums">
                  {missingWaCount}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-secondary">
                  {missingWaCount > 0
                    ? "Ditandai (-) di tabel; lengkapi sebelum kirim laporan WA"
                    : "Seluruh siswa aktif memiliki nomor WA valid"}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
                  KELAS & ROMBEL
                </span>
                <CardTitle className="text-[28px] tabular-nums">
                  {data.classes.length}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-secondary">
                  Tahun ajaran aktif: {activeYearName}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
                  MAPEL & STAF AKTIF
                </span>
                <CardTitle className="text-[28px] tabular-nums">
                  {data.subjects.length}{" "}
                  <span className="text-sm font-normal text-secondary">
                    • {data.staff.filter((s) => s.isActive).length} staf
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-secondary">
                  Terkunci pada tenant sekolah aktif
                </p>
              </CardContent>
            </Card>
          </section>

          {/* Tab Konten Utama */}
          {activeTab === "students" ? (
            <Card className="animate-fade-slide-up">
              <CardHeader className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle>Daftar Siswa & Nomor WA Wali Murid</CardTitle>
                    <p className="mt-1 text-xs text-secondary">
                      Nomor WA otomatis dinormalisasi ke format 628... saat disimpan
                    </p>
                  </div>
                  <span className="text-xs tabular-nums text-secondary">
                    Menampilkan {filteredStudents.length} dari{" "}
                    {data.students.length} siswa
                  </span>
                </div>

                {/* Filter & Pencarian */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative min-w-[220px] flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
                      aria-hidden="true"
                    />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari NIS, nama siswa, wali murid, atau nomor WA..."
                      aria-label="Cari data siswa"
                      className="pl-9"
                    />
                  </div>

                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    aria-label="Filter berdasarkan kelas"
                    className="h-11 rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    <option value="all">Semua Kelas</option>
                    {data.classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        Kelas {cls.name} ({cls.academicYearName})
                      </option>
                    ))}
                  </select>

                  <div
                    role="group"
                    aria-label="Filter status siswa"
                    className="flex rounded-[8px] border border-default bg-subtle p-1"
                  >
                    {(
                      [
                        { id: "all", label: "Semua" },
                        { id: "active", label: "Aktif" },
                        { id: "graduated", label: "Lulus" },
                        { id: "inactive", label: "Nonaktif" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStatusFilter(opt.id)}
                        className={cn(
                          "min-h-[36px] rounded-[6px] px-3 text-xs font-semibold transition-colors",
                          statusFilter === opt.id
                            ? "bg-surface text-brand-primary shadow-xs"
                            : "text-secondary hover:text-text-primary"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                {filteredStudents.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-[12px] border border-default bg-subtle text-secondary">
                      <Users className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <p className="mt-3 text-base font-semibold text-text-primary">
                      Belum ada data siswa untuk filter terpilih
                    </p>
                    <p className="mt-1 max-w-md text-xs text-secondary">
                      Tambahkan siswa secara satuan atau gunakan Import Siswa via Excel untuk mengunggah banyak data sekaligus.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="touch"
                        onClick={() => setIsImportOpen(true)}
                      >
                        Import Siswa via Excel
                      </Button>
                      <Button
                        type="button"
                        size="touch"
                        onClick={openCreateStudentModal}
                      >
                        Tambah Siswa
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead className="border-y border-default bg-subtle text-xs text-secondary">
                        <tr>
                          <th className="px-5 py-3 font-semibold">NIS</th>
                          <th className="px-5 py-3 font-semibold">Nama Siswa</th>
                          <th className="px-5 py-3 font-semibold">Kelas</th>
                          <th className="px-5 py-3 font-semibold">Wali Murid</th>
                          <th className="px-5 py-3 font-semibold">
                            Nomor WA Wali
                          </th>
                          <th className="px-5 py-3 font-semibold">Status</th>
                          <th className="px-5 py-3 font-semibold text-right">
                            Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default">
                        {filteredStudents.map((student) => {
                          const badge = STUDENT_STATUS_BADGE[student.status];
                          return (
                            <tr
                              key={student.id}
                              className="transition-colors hover:bg-subtle/60"
                            >
                              <td className="px-5 py-3.5 font-medium tabular-nums text-text-primary">
                                {student.nis}
                              </td>
                              <td className="px-5 py-3.5 font-semibold text-text-primary">
                                {student.fullName}
                              </td>
                              <td className="px-5 py-3.5 text-sm text-text-primary">
                                {student.className}
                              </td>
                              <td className="px-5 py-3.5 text-sm text-secondary">
                                {student.parentName ?? "-"}
                              </td>
                              <td className="px-5 py-3.5 tabular-nums">
                                {student.parentWaNumber ? (
                                  <span className="font-medium text-text-primary">
                                    {student.parentWaNumber}
                                  </span>
                                ) : (
                                  <span
                                    title="Nomor WA wali murid belum diisi"
                                    className="font-semibold text-secondary"
                                  >
                                    -
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-3.5">
                                <Badge variant={badge.variant}>
                                  {badge.label}
                                </Badge>
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openEditStudentModal(student)}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Ubah
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={isPending}
                                    aria-label={`Hapus ${student.fullName}`}
                                    onClick={() =>
                                      handleDeleteStudent(
                                        student.id,
                                        student.fullName
                                      )
                                    }
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-dangertext" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <div key={activeTab} className="animate-fade-slide-up">
              <MasterDataTabs
                activeTab={activeTab}
                data={data}
                onFeedback={setFeedback}
              />
            </div>
          )}
        </main>
      </div>

      {/* Modal Tambah / Edit Siswa */}
      {isStudentModalOpen ? (
        <div
          className="animate-backdrop-fade fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-modal-title"
        >
          <form
            onSubmit={handleSaveStudent}
            className="animate-modal-pop w-full max-w-lg rounded-[16px] border border-default bg-surface p-6 shadow-[0_4px_16px_rgba(15,23,42,0.08)]"
          >
            <div className="flex items-center justify-between border-b border-default pb-3">
              <h2
                id="student-modal-title"
                className="text-base font-semibold text-text-primary"
              >
                {editingStudentId ? "Ubah Data Siswa" : "Tambah Siswa Baru"}
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsStudentModalOpen(false)}
                aria-label="Tutup formulir siswa"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-secondary">
                    NIS
                  </label>
                  <Input
                    required
                    value={formNis}
                    onChange={(e) => setFormNis(e.target.value)}
                    placeholder="Contoh: 2026015"
                    className="tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-secondary">
                    Kelas
                  </label>
                  <select
                    required
                    value={formClassId}
                    onChange={(e) => setFormClassId(e.target.value)}
                    className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    <option value="">Pilih kelas</option>
                    {data.classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.academicYearName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-secondary">
                  Nama Lengkap Siswa
                </label>
                <Input
                  required
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  placeholder="Contoh: Muhammad Rizky"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-secondary">
                    Nama Wali Murid (Opsional)
                  </label>
                  <Input
                    value={formParentName}
                    onChange={(e) => setFormParentName(e.target.value)}
                    placeholder="Contoh: Bapak Ahmad"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-secondary">
                    Nomor WA Wali (08... / 628...)
                  </label>
                  <Input
                    value={formParentWa}
                    onChange={(e) => setFormParentWa(e.target.value)}
                    placeholder="Kosongkan jika belum ada"
                    className="tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-secondary">
                  Status Siswa
                </label>
                <select
                  value={formStatus}
                  onChange={(e) =>
                    setFormStatus(
                      e.target.value as "active" | "graduated" | "inactive"
                    )
                  }
                  className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  <option value="active">Aktif</option>
                  <option value="graduated">Lulus</option>
                  <option value="inactive">Nonaktif</option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="touch"
                onClick={() => setIsStudentModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" size="touch" disabled={isPending}>
                {isPending ? "Menyimpan..." : "Simpan Data Siswa"}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Drawer Import Siswa via Excel */}
      <ImportExcelDrawer
        open={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        classOptions={data.classes.map((c) => ({ id: c.id, name: c.name }))}
        onSuccessFeedback={(message) => setFeedback({ ok: true, message })}
      />
    </div>
  );
}
