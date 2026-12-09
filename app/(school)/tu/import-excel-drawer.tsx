"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, RefreshCw, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type ImportValidationResult } from "@/lib/tu/excel-import";
import {
  commitStudentImportAction,
  previewStudentImportAction,
  revalidateStudentImportAction,
} from "./actions";

interface ImportExcelDrawerProps {
  open: boolean;
  onClose: () => void;
  classOptions: Array<{ id: string; name: string }>;
  onSuccessFeedback: (message: string) => void;
}

export function ImportExcelDrawer({
  open,
  onClose,
  classOptions,
  onSuccessFeedback,
}: ImportExcelDrawerProps) {
  const router = useRouter();
  const [isParsing, startParsing] = useTransition();
  const [isSaving, startSaving] = useTransition();
  const [preview, setPreview] = useState<ImportValidationResult | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [selectedFileName, setSelectedFileName] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFileName(file.name);
    setFeedback(null);

    const formData = new FormData();
    formData.append("file", file);

    startParsing(async () => {
      const res = await previewStudentImportAction(formData);
      if (!res.ok || !res.preview) {
        setPreview(null);
        setFeedback({ ok: false, message: res.message });
        return;
      }
      setPreview(res.preview);
      setFeedback({ ok: true, message: res.message });
    });
  }

  function handleCellChange(
    rowIndex: number,
    field: "nis" | "fullName" | "className" | "parentName" | "rawWaNumber",
    value: string
  ) {
    setPreview((prev) => {
      if (!prev) return prev;
      const nextRows = prev.rows.map((row, idx) =>
        idx === rowIndex ? { ...row, [field]: value } : row
      );
      return { ...prev, rows: nextRows };
    });
  }

  function toRawInputs(result: ImportValidationResult) {
    return result.rows.map((r) => ({
      rowNumber: r.rowNumber,
      nis: r.nis,
      fullName: r.fullName,
      className: r.className,
      parentName: r.parentName,
      parentWaNumber: r.rawWaNumber,
    }));
  }

  function handleRevalidate() {
    if (!preview) return;
    setFeedback(null);
    startParsing(async () => {
      const res = await revalidateStudentImportAction(toRawInputs(preview));
      if (!res.ok || !res.preview) {
        setFeedback({ ok: false, message: res.message });
        return;
      }
      setPreview(res.preview);
      setFeedback({ ok: true, message: res.message });
    });
  }

  function handleCommitImport() {
    if (!preview) return;
    setFeedback(null);
    startSaving(async () => {
      const res = await commitStudentImportAction(toRawInputs(preview));
      if (!res.ok) {
        setFeedback({ ok: false, message: res.message });
        return;
      }
      setPreview(null);
      setSelectedFileName("");
      setFeedback(null);
      onSuccessFeedback(res.message);
      router.refresh();
      onClose();
    });
  }

  return (
    <div
      className="animate-backdrop-fade fixed inset-0 z-50 flex justify-end bg-text-primary/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-excel-drawer-title"
    >
      <div className="animate-drawer-slide flex h-full w-full max-w-4xl flex-col border-l border-default bg-surface shadow-[0_4px_16px_rgba(15,23,42,0.08)]">
        <div className="flex items-center justify-between border-b border-default px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-soft text-brand-primary">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="import-excel-drawer-title"
                className="text-base font-semibold text-text-primary"
              >
                Import Siswa via Excel atau CSV
              </h2>
              <p className="text-xs text-secondary">
                Unggah file .xlsx atau .csv, periksa hasil validasi per baris, lalu simpan batch valid secara atomik
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="touch"
            onClick={onClose}
            aria-label="Tutup panel import Excel"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Langkah 1: Unduh Templat & Unggah File */}
          <div className="rounded-[12px] border border-default bg-subtle p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-text-primary">
                  1. Siapkan & Unggah File Data Siswa
                </p>
                <p className="mt-0.5 text-xs text-secondary">
                  Kolom wajib: nis, full_name, class_name. Opsional: parent_name, parent_wa_number (08... atau 628...).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/api/tu/students/template?format=xlsx"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-default bg-surface px-3 py-2 text-xs font-semibold text-text-primary hover:bg-subtle"
                >
                  <Download className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                  Unduh Templat .xlsx
                </a>
                <a
                  href="/api/tu/students/template?format=csv"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-default bg-surface px-3 py-2 text-xs font-semibold text-text-primary hover:bg-subtle"
                >
                  <Download className="h-4 w-4 text-secondary" aria-hidden="true" />
                  Templat .csv
                </a>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[8px] bg-brand-primary px-4 py-2 text-sm font-semibold text-surface hover:bg-brand-primary/90">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{isParsing ? "Memproses File..." : "Pilih File .xlsx / .csv"}</span>
                <input
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={handleFileChange}
                  disabled={isParsing || isSaving}
                  className="sr-only"
                />
              </label>
              <span className="text-xs text-secondary">
                {selectedFileName
                  ? `File dipilih: ${selectedFileName}`
                  : "Belum ada file dipilih (maks. 5 MB, 1.000 baris)"}
              </span>
            </div>
          </div>

          {feedback ? (
            <div
              role="status"
              className={`rounded-[12px] border px-4 py-3 text-sm ${
                feedback.ok
                  ? "border-default bg-successbg text-successtext"
                  : "border-default bg-dangerbg text-dangertext"
              }`}
            >
              {feedback.message}
            </div>
          ) : null}

          {/* Langkah 2: Pratinjau Hasil Validasi */}
          {preview ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 tabular-nums">
                  <Badge variant="neutral">Total: {preview.rows.length} baris</Badge>
                  <Badge variant="success">Valid: {preview.validCount}</Badge>
                  <Badge variant={preview.errorCount > 0 ? "danger" : "neutral"}>
                    Error: {preview.errorCount}
                  </Badge>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="touch"
                  onClick={handleRevalidate}
                  disabled={isParsing || isSaving}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Validasi Ulang Perubahan
                </Button>
              </div>

              {preview.quotaExceeded && preview.quotaMessage ? (
                <div className="rounded-[12px] border border-default bg-dangerbg px-4 py-3 text-sm font-medium text-dangertext">
                  {preview.quotaMessage}
                </div>
              ) : null}

              <div className="overflow-x-auto rounded-[12px] border border-default">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-default bg-subtle text-secondary">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Baris</th>
                      <th className="px-3 py-2.5 font-semibold">NIS</th>
                      <th className="px-3 py-2.5 font-semibold">Nama Siswa</th>
                      <th className="px-3 py-2.5 font-semibold">Kelas</th>
                      <th className="px-3 py-2.5 font-semibold">Wali Murid</th>
                      <th className="px-3 py-2.5 font-semibold">No. WA Wali</th>
                      <th className="px-3 py-2.5 font-semibold">Status & Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default bg-surface">
                    {preview.rows.map((row, index) => (
                      <tr
                        key={`${row.rowNumber}-${index}`}
                        className={
                          row.status === "error" ? "bg-dangerbg/25" : undefined
                        }
                      >
                        <td className="px-3 py-2 tabular-nums text-secondary">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            value={row.nis}
                            onChange={(e) =>
                              handleCellChange(index, "nis", e.target.value)
                            }
                            aria-label={`NIS baris ${row.rowNumber}`}
                            className="h-9 min-w-[96px] text-xs tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            value={row.fullName}
                            onChange={(e) =>
                              handleCellChange(index, "fullName", e.target.value)
                            }
                            aria-label={`Nama siswa baris ${row.rowNumber}`}
                            className="h-9 min-w-[140px] text-xs"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            value={row.className}
                            onChange={(e) =>
                              handleCellChange(index, "className", e.target.value)
                            }
                            list="tu-import-class-list"
                            aria-label={`Kelas baris ${row.rowNumber}`}
                            className="h-9 min-w-[84px] text-xs"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            value={row.parentName}
                            onChange={(e) =>
                              handleCellChange(index, "parentName", e.target.value)
                            }
                            aria-label={`Nama wali baris ${row.rowNumber}`}
                            className="h-9 min-w-[120px] text-xs"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            value={row.rawWaNumber}
                            onChange={(e) =>
                              handleCellChange(index, "rawWaNumber", e.target.value)
                            }
                            placeholder="-"
                            aria-label={`Nomor WA baris ${row.rowNumber}`}
                            className="h-9 min-w-[128px] text-xs tabular-nums"
                          />
                          {row.normalizedWaNumber ? (
                            <span className="mt-1 block text-[11px] tabular-nums text-successtext">
                              Normal: {row.normalizedWaNumber}
                            </span>
                          ) : null}
                        </td>
                        <td className="min-w-[190px] px-3 py-2">
                          {row.status === "valid" ? (
                            <Badge variant="success">Valid</Badge>
                          ) : (
                            <div className="space-y-1">
                              <Badge variant="danger">Error</Badge>
                              <p className="text-[11px] leading-snug text-dangertext">
                                {row.errors.join(" ")}
                              </p>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <datalist id="tu-import-class-list">
                {classOptions.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-default bg-subtle px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-[12px] border border-default bg-surface text-secondary">
                <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-text-primary">
                Pratinjau import akan muncul di sini
              </p>
              <p className="mt-1 max-w-md text-xs text-secondary">
                Anda dapat mengedit NIS, kelas, atau nomor WA langsung di tabel pratinjau sebelum menyimpan data siswa valid ke database.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-default bg-subtle px-6 py-4">
          <span className="text-xs text-secondary">
            {preview && preview.errorCount > 0
              ? "Baris bertanda Error tidak akan disimpan kecuali Anda perbaiki lalu klik Validasi Ulang."
              : "Penyimpanan dilakukan dalam satu transaksi atomik."}
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="touch" onClick={onClose}>
              Tutup
            </Button>
            <Button
              type="button"
              size="touch"
              onClick={handleCommitImport}
              disabled={
                !preview ||
                preview.validCount === 0 ||
                preview.quotaExceeded ||
                isParsing ||
                isSaving
              }
            >
              {isSaving
                ? "Menyimpan..."
                : `Simpan ${preview?.validCount ?? 0} Siswa Valid`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
