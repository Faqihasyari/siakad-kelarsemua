"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { type TuWorkspaceData } from "@/lib/tu";
import {
  activateAcademicYearAction,
  createAcademicYearAction,
  createStaffAction,
  deleteAcademicYearAction,
  deleteClassAction,
  deleteSubjectAction,
  promoteStudentsAction,
  updateStaffAction,
  upsertClassAction,
  upsertSubjectAction,
} from "./actions";

interface MasterDataTabsProps {
  activeTab: "classes" | "subjects" | "academic_years" | "staff";
  data: TuWorkspaceData;
  onFeedback: (res: { ok: boolean; message: string }) => void;
}

const ROLE_LABELS: Record<"school_admin" | "treasurer" | "teacher", string> = {
  school_admin: "Admin TU",
  treasurer: "Bendahara",
  teacher: "Guru",
};

export function MasterDataTabs({
  activeTab,
  data,
  onFeedback,
}: MasterDataTabsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // State Kelas
  const activeYearId =
    data.academicYears.find((y) => y.isActive)?.id ??
    data.academicYears[0]?.id ??
    "";
  const [classFormId, setClassFormId] = useState<string | undefined>(undefined);
  const [classYearId, setClassYearId] = useState<string>(activeYearId);
  const [className, setClassName] = useState("");
  const [classTeacherId, setClassTeacherId] = useState("");

  // State Kenaikan Kelas Massal
  const [sourceClassId, setSourceClassId] = useState<string>(
    data.classes[0]?.id ?? ""
  );
  const [targetClassId, setTargetClassId] = useState<string>(
    data.classes[1]?.id ?? ""
  );
  const [promoteMode, setPromoteMode] = useState<"promote" | "graduate">(
    "promote"
  );
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  // State Mata Pelajaran
  const [subjectFormId, setSubjectFormId] = useState<string | undefined>(
    undefined
  );
  const [subjectName, setSubjectName] = useState("");
  const [subjectCode, setSubjectCode] = useState("");

  // State Tahun Ajaran
  const [newYearName, setNewYearName] = useState("");
  const [newYearActive, setNewYearActive] = useState(false);

  // State Staf
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffRole, setStaffRole] = useState<
    "teacher" | "treasurer" | "school_admin"
  >("teacher");
  const [staffPassword, setStaffPassword] = useState("");

  const activeTeachers = data.staff.filter(
    (s) => s.role === "teacher" && s.isActive
  );

  const promotionCandidates = data.students.filter(
    (s) => s.classId === sourceClassId && s.status === "active"
  );

  function runAction(fn: () => Promise<{ ok: boolean; message: string }>) {
    startTransition(async () => {
      const res = await fn();
      onFeedback(res);
      if (res.ok) {
        router.refresh();
      }
    });
  }

  if (activeTab === "classes") {
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle>Daftar Kelas & Wali Kelas</CardTitle>
                <p className="mt-1 text-xs text-secondary">
                  Kelola rombel per tahun ajaran dan tetapkan guru wali kelas
                </p>
              </div>
              <Badge variant="neutral" className="tabular-nums">
                {data.classes.length} kelas
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              {data.classes.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-secondary">
                  Belum ada kelas terdaftar. Tambahkan tahun ajaran aktif terlebih dahulu lalu buat kelas baru.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-y border-default bg-subtle text-xs text-secondary">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Kelas</th>
                        <th className="px-5 py-3 font-semibold">Tahun Ajaran</th>
                        <th className="px-5 py-3 font-semibold">Wali Kelas</th>
                        <th className="px-5 py-3 font-semibold text-right">Siswa</th>
                        <th className="px-5 py-3 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default">
                      {data.classes.map((cls) => (
                        <tr key={cls.id}>
                          <td className="px-5 py-3 font-semibold text-text-primary">
                            {cls.name}
                          </td>
                          <td className="px-5 py-3 text-xs text-secondary">
                            <span>{cls.academicYearName}</span>
                            {cls.academicYearActive ? (
                              <Badge variant="success" className="ml-2">
                                Aktif
                              </Badge>
                            ) : null}
                          </td>
                          <td className="px-5 py-3 text-sm text-text-primary">
                            {cls.homeroomTeacherName ?? (
                              <span className="text-secondary">-</span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums text-text-primary">
                            {cls.studentCount}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setClassFormId(cls.id);
                                  setClassYearId(cls.academicYearId);
                                  setClassName(cls.name);
                                  setClassTeacherId(cls.homeroomTeacherId ?? "");
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Ubah
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isPending || cls.studentCount > 0}
                                title={
                                  cls.studentCount > 0
                                    ? "Kelas masih berisi siswa"
                                    : "Hapus kelas"
                                }
                                onClick={() =>
                                  runAction(() => deleteClassAction(cls.id))
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5 text-dangertext" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Kenaikan Kelas Massal (3.6) */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                <CardTitle>Kenaikan Kelas & Kelulusan Massal</CardTitle>
              </div>
              <p className="text-xs text-secondary">
                Pratinjau daftar siswa aktif kelas asal sebelum memindahkan atau meluluskan dalam satu transaksi
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-secondary">
                    Kelas Asal
                  </label>
                  <select
                    value={sourceClassId}
                    onChange={(e) => {
                      setSourceClassId(e.target.value);
                      setSelectedStudentIds([]);
                    }}
                    className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    <option value="">Pilih kelas asal</option>
                    {data.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.academicYearName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-secondary">
                    Aksi
                  </label>
                  <select
                    value={promoteMode}
                    onChange={(e) =>
                      setPromoteMode(e.target.value as "promote" | "graduate")
                    }
                    className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    <option value="promote">Naik ke Kelas Tujuan</option>
                    <option value="graduate">Tandai Lulus (Alumni)</option>
                  </select>
                </div>

                {promoteMode === "promote" ? (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-secondary">
                      Kelas Tujuan
                    </label>
                    <select
                      value={targetClassId}
                      onChange={(e) => setTargetClassId(e.target.value)}
                      className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                    >
                      <option value="">Pilih kelas tujuan</option>
                      {data.classes
                        .filter((c) => c.id !== sourceClassId)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.academicYearName})
                          </option>
                        ))}
                    </select>
                  </div>
                ) : null}
              </div>

              {promotionCandidates.length === 0 ? (
                <div className="rounded-[12px] border border-default bg-subtle px-4 py-6 text-center text-xs text-secondary">
                  Tidak ada siswa aktif pada kelas asal yang dipilih.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-secondary tabular-nums">
                      Pratinjau: {selectedStudentIds.length} dari {promotionCandidates.length} siswa aktif dipilih
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedStudentIds(
                          selectedStudentIds.length === promotionCandidates.length
                            ? []
                            : promotionCandidates.map((s) => s.id)
                        )
                      }
                      className="font-semibold text-brand-primary hover:underline"
                    >
                      {selectedStudentIds.length === promotionCandidates.length
                        ? "Batalkan Semua"
                        : "Pilih Semua Siswa"}
                    </button>
                  </div>

                  <div className="max-h-52 divide-y divide-default overflow-y-auto rounded-[12px] border border-default bg-surface">
                    {promotionCandidates.map((student) => {
                      const checked = selectedStudentIds.includes(student.id);
                      return (
                        <label
                          key={student.id}
                          className="flex cursor-pointer items-center justify-between px-4 py-2.5 text-sm hover:bg-subtle"
                        >
                          <span className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedStudentIds((prev) =>
                                  e.target.checked
                                    ? [...prev, student.id]
                                    : prev.filter((id) => id !== student.id)
                                )
                              }
                              className="h-4 w-4 accent-brand-primary"
                            />
                            <span className="font-medium text-text-primary">
                              {student.fullName}
                            </span>
                          </span>
                          <span className="text-xs tabular-nums text-secondary">
                            NIS {student.nis}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <Button
                    type="button"
                    size="touch"
                    disabled={isPending || selectedStudentIds.length === 0}
                    onClick={() =>
                      runAction(async () => {
                        const res = await promoteStudentsAction({
                          sourceClassId,
                          targetClassId:
                            promoteMode === "promote" ? targetClassId : null,
                          studentIds: selectedStudentIds,
                          mode: promoteMode,
                        });
                        if (res.ok) setSelectedStudentIds([]);
                        return res;
                      })
                    }
                  >
                    {promoteMode === "graduate"
                      ? `Luluskan ${selectedStudentIds.length} Siswa Terpilih`
                      : `Pindahkan ${selectedStudentIds.length} Siswa ke Kelas Tujuan`}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Form Tambah / Ubah Kelas */}
        <div className="lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>{classFormId ? "Ubah Data Kelas" : "Tambah Kelas Baru"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-secondary">
                  Tahun Ajaran
                </label>
                <select
                  value={classYearId}
                  onChange={(e) => setClassYearId(e.target.value)}
                  className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  <option value="">Pilih tahun ajaran</option>
                  {data.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} {y.isActive ? "(Aktif)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-secondary">
                  Nama Kelas / Rombel
                </label>
                <Input
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Contoh: 7A, 8B, X IPA 1"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-secondary">
                  Wali Kelas (Opsional)
                </label>
                <select
                  value={classTeacherId}
                  onChange={(e) => setClassTeacherId(e.target.value)}
                  className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  <option value="">Belum ditetapkan</option>
                  {activeTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="touch"
                  disabled={isPending}
                  onClick={() =>
                    runAction(async () => {
                      const res = await upsertClassAction({
                        id: classFormId,
                        academicYearId: classYearId,
                        name: className,
                        homeroomTeacherId: classTeacherId || null,
                      });
                      if (res.ok) {
                        setClassFormId(undefined);
                        setClassName("");
                        setClassTeacherId("");
                      }
                      return res;
                    })
                  }
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {classFormId ? "Simpan Perubahan Kelas" : "Tambah Kelas"}
                </Button>
                {classFormId ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="touch"
                    onClick={() => {
                      setClassFormId(undefined);
                      setClassName("");
                      setClassTeacherId("");
                    }}
                  >
                    Batal
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (activeTab === "subjects") {
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Daftar Mata Pelajaran</CardTitle>
              <p className="mt-1 text-xs text-secondary">
                Digunakan oleh guru saat menginput nilai dan mengirim laporan ke WA wali
              </p>
            </div>
            <Badge variant="neutral" className="tabular-nums">
              {data.subjects.length} mapel
            </Badge>
          </CardHeader>
          <CardContent className="p-0">
            {data.subjects.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-secondary">
                Belum ada mata pelajaran terdaftar.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-y border-default bg-subtle text-xs text-secondary">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Kode</th>
                    <th className="px-5 py-3 font-semibold">Nama Mata Pelajaran</th>
                    <th className="px-5 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default">
                  {data.subjects.map((sub) => (
                    <tr key={sub.id}>
                      <td className="px-5 py-3 font-mono text-xs tabular-nums text-secondary">
                        {sub.code ?? "-"}
                      </td>
                      <td className="px-5 py-3 font-medium text-text-primary">
                        {sub.name}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSubjectFormId(sub.id);
                              setSubjectName(sub.name);
                              setSubjectCode(sub.code ?? "");
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isPending}
                            onClick={() =>
                              runAction(() => deleteSubjectAction(sub.id))
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-dangertext" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>
              {subjectFormId ? "Ubah Mata Pelajaran" : "Tambah Mata Pelajaran"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-secondary">
                Nama Mata Pelajaran
              </label>
              <Input
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Contoh: Matematika"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-secondary">
                Kode Mapel (Opsional)
              </label>
              <Input
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
                placeholder="Contoh: MTK"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="touch"
                disabled={isPending}
                onClick={() =>
                  runAction(async () => {
                    const res = await upsertSubjectAction({
                      id: subjectFormId,
                      name: subjectName,
                      code: subjectCode || null,
                    });
                    if (res.ok) {
                      setSubjectFormId(undefined);
                      setSubjectName("");
                      setSubjectCode("");
                    }
                    return res;
                  })
                }
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {subjectFormId ? "Simpan Perubahan" : "Tambah Mapel"}
              </Button>
              {subjectFormId ? (
                <Button
                  type="button"
                  variant="outline"
                  size="touch"
                  onClick={() => {
                    setSubjectFormId(undefined);
                    setSubjectName("");
                    setSubjectCode("");
                  }}
                >
                  Batal
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (activeTab === "academic_years") {
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Tahun Ajaran Sekolah</CardTitle>
            <p className="text-xs text-secondary">
              Hanya satu tahun ajaran yang dapat berstatus aktif pada satu waktu
            </p>
          </CardHeader>
          <CardContent className="p-0">
            {data.academicYears.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-secondary">
                Belum ada tahun ajaran.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-y border-default bg-subtle text-xs text-secondary">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Tahun Ajaran</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold text-right">Kelas</th>
                    <th className="px-5 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default">
                  {data.academicYears.map((year) => (
                    <tr key={year.id}>
                      <td className="px-5 py-3 font-semibold text-text-primary tabular-nums">
                        {year.name}
                      </td>
                      <td className="px-5 py-3">
                        {year.isActive ? (
                          <Badge variant="success">Aktif</Badge>
                        ) : (
                          <Badge variant="neutral">Arsip</Badge>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-secondary">
                        {year.classCount}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {!year.isActive ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={isPending}
                              onClick={() =>
                                runAction(() =>
                                  activateAcademicYearAction(year.id)
                                )
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Jadikan Aktif
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={
                              isPending || year.isActive || year.classCount > 0
                            }
                            onClick={() =>
                              runAction(() => deleteAcademicYearAction(year.id))
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-dangertext" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Tambah Tahun Ajaran</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-secondary">
                Nama Tahun Ajaran
              </label>
              <Input
                value={newYearName}
                onChange={(e) => setNewYearName(e.target.value)}
                placeholder="Contoh: 2026/2027"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-text-primary">
              <input
                type="checkbox"
                checked={newYearActive}
                onChange={(e) => setNewYearActive(e.target.checked)}
                className="h-4 w-4 accent-brand-primary"
              />
              Langsung aktifkan setelah disimpan
            </label>
            <Button
              type="button"
              size="touch"
              disabled={isPending}
              onClick={() =>
                runAction(async () => {
                  const res = await createAcademicYearAction({
                    name: newYearName,
                    isActive: newYearActive,
                  });
                  if (res.ok) {
                    setNewYearName("");
                    setNewYearActive(false);
                  }
                  return res;
                })
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Simpan Tahun Ajaran
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-7">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Akun Staf & Guru Sekolah</CardTitle>
            <p className="mt-1 text-xs text-secondary">
              Akun terikat pada tenant sekolah aktif (guru, bendahara, admin TU)
            </p>
          </div>
          <Badge variant="neutral" className="tabular-nums">
            {data.staff.length} akun
          </Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-y border-default bg-subtle text-xs text-secondary">
                <tr>
                  <th className="px-5 py-3 font-semibold">Nama & Email</th>
                  <th className="px-5 py-3 font-semibold">Peran</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default">
                {data.staff.map((member) => (
                  <tr key={member.id}>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-text-primary">
                        {member.name}
                      </p>
                      <p className="text-xs text-secondary">{member.email}</p>
                    </td>
                    <td className="px-5 py-3">
                      <Badge variant="info">{ROLE_LABELS[member.role]}</Badge>
                    </td>
                    <td className="px-5 py-3">
                      <Badge variant={member.isActive ? "success" : "neutral"}>
                        {member.isActive ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending}
                        onClick={() =>
                          runAction(() =>
                            updateStaffAction({
                              userId: member.id,
                              name: member.name,
                              role: member.role,
                              isActive: !member.isActive,
                            })
                          )
                        }
                      >
                        {member.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle>Tambah Akun Staf / Guru</CardTitle>
          <p className="text-xs text-secondary">
            Membuat akun login di Supabase Auth dan profil sekolah secara atomik
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-secondary">
              Nama Lengkap
            </label>
            <Input
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Contoh: Ibu Kartini, S.Pd"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-secondary">
              Email Login
            </label>
            <Input
              type="email"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="nama@sekolah.sch.id"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-secondary">
              Peran di Sekolah
            </label>
            <select
              value={staffRole}
              onChange={(e) =>
                setStaffRole(
                  e.target.value as "teacher" | "treasurer" | "school_admin"
                )
              }
              className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              <option value="teacher">Guru / Wali Kelas</option>
              <option value="treasurer">Bendahara Sekolah</option>
              <option value="school_admin">Admin TU</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-secondary">
              Kata Sandi Awal (min. 8 karakter)
            </label>
            <Input
              type="password"
              value={staffPassword}
              onChange={(e) => setStaffPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
            />
          </div>
          <Button
            type="button"
            size="touch"
            disabled={isPending}
            onClick={() =>
              runAction(async () => {
                const res = await createStaffAction({
                  name: staffName,
                  email: staffEmail,
                  role: staffRole,
                  password: staffPassword,
                });
                if (res.ok) {
                  setStaffName("");
                  setStaffEmail("");
                  setStaffPassword("");
                }
                return res;
              })
            }
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Buat Akun Staf
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
