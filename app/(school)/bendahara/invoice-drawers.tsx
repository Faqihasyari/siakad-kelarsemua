"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, Receipt, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type BendaharaDashboardData } from "@/lib/finance";
import { calculatePaymentTransition } from "@/lib/finance/schemas";
import { formatRupiah, formatTanggalJakarta } from "@/lib/utils";
import { generateInvoicesAction, recordPaymentAction } from "./actions";

type InvoiceItem = BendaharaDashboardData["invoices"][number];
type PaymentItem = BendaharaDashboardData["payments"][number];

function todayJakartaDateInput(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function currentJakartaMonthInput(): string {
  return todayJakartaDateInput().slice(0, 7);
}

// =============================================================================
// Drawer Catat Pembayaran (02A)
// =============================================================================

interface RecordPaymentDrawerProps {
  invoice: InvoiceItem | null;
  onClose: () => void;
  onResult: (res: { ok: boolean; message: string }) => void;
}

export function RecordPaymentDrawer({
  invoice,
  onClose,
  onResult,
}: RecordPaymentDrawerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [amountInput, setAmountInput] = useState(() =>
    invoice ? String(Math.max(0, invoice.amount - invoice.paidAmount)) : ""
  );
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "transfer">("cash");
  const [paidAt, setPaidAt] = useState(todayJakartaDateInput);
  const [notes, setNotes] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!invoice) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [invoice, onClose]);

  if (!invoice) return null;

  const remainingBefore = Math.max(0, invoice.amount - invoice.paidAmount);
  const parsedAmount = Number.parseInt(amountInput, 10);

  let previewError: string | null = null;
  let previewRemainingAfter = remainingBefore;
  let previewNextStatus: "partial" | "paid" | null = null;

  if (!Number.isNaN(parsedAmount) && amountInput.trim().length > 0) {
    try {
      const transition = calculatePaymentTransition({
        amount: invoice.amount,
        paidAmount: invoice.paidAmount,
        status: invoice.status,
        paymentAmount: parsedAmount,
      });
      previewRemainingAfter = transition.remainingAfter;
      previewNextStatus = transition.nextStatus;
    } catch (err) {
      previewError = err instanceof Error ? err.message : "Nominal tidak valid.";
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!invoice) return;
    setLocalError(null);

    if (previewError || !Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setLocalError(previewError ?? "Masukkan nominal pembayaran yang valid.");
      return;
    }

    startTransition(async () => {
      const res = await recordPaymentAction({
        invoiceId: invoice.id,
        amount: parsedAmount,
        paymentMethod,
        paidAt,
        notes: notes || null,
      });
      if (!res.ok) {
        setLocalError(res.message);
        return;
      }
      onResult(res);
      router.refresh();
      onClose();
    });
  }

  return (
    <div
      className="animate-backdrop-fade fixed inset-0 z-50 flex justify-end bg-text-primary/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-payment-title"
    >
      <form
        onSubmit={handleSubmit}
        className="animate-drawer-slide flex h-full w-full max-w-md flex-col border-l border-default bg-surface shadow-[0_4px_16px_rgba(15,23,42,0.08)]"
      >
        <div className="flex items-center justify-between border-b border-default px-6 py-4">
          <div>
            <h2
              id="record-payment-title"
              className="text-base font-semibold text-text-primary"
            >
              Catat Pembayaran Tunai / Transfer
            </h2>
            <p className="text-xs tabular-nums text-secondary">
              {invoice.invoiceNumber} • {invoice.studentName}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="touch"
            onClick={onClose}
            aria-label="Tutup drawer pembayaran"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {/* Ringkasan Tagihan */}
          <div className="space-y-2 rounded-[12px] border border-default bg-subtle p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-secondary">Siswa / Kelas</span>
              <span className="font-semibold text-text-primary">
                {invoice.studentName} ({invoice.className})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-secondary">Jenis Biaya</span>
              <span className="font-medium text-text-primary">
                {invoice.feeTypeName}
                {invoice.periodMonth ? ` (${invoice.periodMonth})` : ""}
              </span>
            </div>
            <div className="flex justify-between border-t border-default pt-2 tabular-nums">
              <span className="text-secondary">Total Tagihan</span>
              <span className="font-semibold text-text-primary">
                {formatRupiah(invoice.amount)}
              </span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span className="text-secondary">Sudah Dibayar</span>
              <span className="font-medium text-successtext">
                {formatRupiah(invoice.paidAmount)}
              </span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span className="font-semibold text-text-primary">Sisa Tagihan</span>
              <span className="font-semibold text-brand-primary">
                {formatRupiah(remainingBefore)}
              </span>
            </div>
          </div>

          {localError ? (
            <div className="rounded-[12px] border border-default bg-dangerbg px-4 py-3 text-xs font-medium text-dangertext">
              {localError}
            </div>
          ) : null}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-secondary">
                Nominal Bayar (Rp)
              </label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setAmountInput(String(Math.ceil(remainingBefore / 2)))}
                  className="rounded-[6px] bg-soft px-2 py-0.5 text-xs font-semibold text-brand-primary hover:bg-chartsoft"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => setAmountInput(String(remainingBefore))}
                  className="rounded-[6px] bg-soft px-2 py-0.5 text-xs font-semibold text-brand-primary hover:bg-chartsoft"
                >
                  Lunasi Sisa
                </button>
              </div>
            </div>
            <Input
              type="number"
              min={1}
              max={remainingBefore}
              step={1}
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="tabular-nums"
            />
            {previewError ? (
              <p className="mt-1 text-xs text-dangertext">{previewError}</p>
            ) : previewNextStatus ? (
              <div className="mt-2 flex items-center justify-between rounded-[8px] border border-default bg-subtle px-3 py-2 text-xs tabular-nums">
                <span className="text-secondary">
                  Sisa setelah bayar:{" "}
                  <strong className="text-text-primary">
                    {formatRupiah(previewRemainingAfter)}
                  </strong>
                </span>
                <Badge
                  variant={previewNextStatus === "paid" ? "success" : "warning"}
                >
                  {previewNextStatus === "paid" ? "Akan Lunas" : "Cicilan"}
                </Badge>
              </div>
            ) : null}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-secondary">
              Metode Pembayaran
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: "cash", label: "Tunai di Kasir" },
                  { value: "transfer", label: "Transfer Bank" },
                ] as const
              ).map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setPaymentMethod(m.value)}
                  className={`min-h-[44px] rounded-[8px] border px-3 text-sm font-semibold transition-colors ${
                    paymentMethod === m.value
                      ? "border-brand-primary bg-soft text-brand-primary"
                      : "border-default bg-surface text-secondary hover:bg-subtle"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-secondary">
              Tanggal Pembayaran
            </label>
            <Input
              type="date"
              required
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              className="tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-secondary">
              Catatan (Opsional)
            </label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Misal: Transfer BCA a.n. Wali Murid"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-default bg-subtle px-6 py-4">
          <Button type="button" variant="outline" size="touch" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="submit"
            size="touch"
            disabled={isPending || Boolean(previewError)}
          >
            {isPending ? "Menyimpan..." : "Simpan Pembayaran"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// =============================================================================
// Modal Generate Tagihan Massal (4.2)
// =============================================================================

interface GenerateInvoicesModalProps {
  open: boolean;
  onClose: () => void;
  data: BendaharaDashboardData;
  onResult: (res: { ok: boolean; message: string }) => void;
}

export function GenerateInvoicesModal({
  open,
  onClose,
  data,
  onResult,
}: GenerateInvoicesModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feeTypeId, setFeeTypeId] = useState(data.feeTypes[0]?.id ?? "");
  const [scope, setScope] = useState<"all" | "class">("all");
  const [classId, setClassId] = useState(data.classes[0]?.id ?? "");
  const [periodMonth, setPeriodMonth] = useState(currentJakartaMonthInput);
  const [dueDate, setDueDate] = useState("");
  const [customAmount, setCustomAmount] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedFeeType = data.feeTypes.find((f) => f.id === feeTypeId);
  const targetCount =
    scope === "all"
      ? data.activeStudentCount
      : (data.classes.find((c) => c.id === classId)?.activeStudentCount ?? 0);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);

    const parsedCustom =
      customAmount.trim().length > 0 ? Number.parseInt(customAmount, 10) : null;

    startTransition(async () => {
      const res = await generateInvoicesAction({
        feeTypeId,
        scope,
        classId: scope === "class" ? classId : null,
        periodMonth:
          selectedFeeType?.billingCycle === "monthly" ? periodMonth : null,
        dueDate: dueDate || null,
        customAmount: parsedCustom,
      });

      if (!res.ok) {
        setLocalError(res.message);
        return;
      }
      onResult(res);
      router.refresh();
      onClose();
    });
  }

  return (
    <div
      className="animate-backdrop-fade fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generate-invoices-title"
    >
      <form
        onSubmit={handleSubmit}
        className="animate-modal-pop w-full max-w-lg rounded-[16px] border border-default bg-surface p-6 shadow-[0_4px_16px_rgba(15,23,42,0.08)]"
      >
        <div className="flex items-center justify-between border-b border-default pb-3">
          <div>
            <h2
              id="generate-invoices-title"
              className="text-base font-semibold text-text-primary"
            >
              Generate Tagihan Massal
            </h2>
            <p className="text-xs text-secondary">
              Idempoten: siswa yang sudah ditagih pada periode sama dilewati otomatis
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Tutup modal generate tagihan"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="mt-4 space-y-4">
          {localError ? (
            <div className="rounded-[12px] border border-default bg-dangerbg px-4 py-3 text-xs font-medium text-dangertext">
              {localError}
            </div>
          ) : null}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-secondary">
              Jenis Biaya
            </label>
            <select
              required
              value={feeTypeId}
              onChange={(e) => setFeeTypeId(e.target.value)}
              className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              <option value="">Pilih jenis biaya</option>
              {data.feeTypes.map((ft) => (
                <option key={ft.id} value={ft.id}>
                  {ft.name} ({formatRupiah(ft.defaultAmount)} •{" "}
                  {ft.billingCycle === "monthly" ? "Bulanan" : "Sekali Bayar"})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-secondary">
                Target Siswa
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as "all" | "class")}
                className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              >
                <option value="all">Seluruh Siswa Aktif</option>
                <option value="class">Per Kelas</option>
              </select>
            </div>

            {scope === "class" ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-secondary">
                  Pilih Kelas
                </label>
                <select
                  required
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  {data.classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.activeStudentCount} aktif)
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-secondary">
                  Nominal Khusus (Opsional)
                </label>
                <Input
                  type="number"
                  min={1000}
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  placeholder={
                    selectedFeeType
                      ? String(selectedFeeType.defaultAmount)
                      : "Default jenis biaya"
                  }
                  className="tabular-nums"
                />
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {selectedFeeType?.billingCycle === "monthly" ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-secondary">
                  Bulan Periode Tagihan
                </label>
                <Input
                  type="month"
                  required
                  value={periodMonth}
                  onChange={(e) => setPeriodMonth(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            ) : null}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-secondary">
                Jatuh Tempo (Opsional)
              </label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>

          <div className="rounded-[12px] border border-default bg-subtle px-4 py-3 text-xs text-secondary tabular-nums">
            Perkiraan target:{" "}
            <strong className="text-text-primary">{targetCount} siswa aktif</strong>{" "}
            dengan nominal{" "}
            <strong className="text-text-primary">
              {formatRupiah(
                customAmount.trim()
                  ? Number.parseInt(customAmount, 10) || 0
                  : (selectedFeeType?.defaultAmount ?? 0)
              )}
            </strong>{" "}
            per siswa.
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="outline" size="touch" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="submit"
            size="touch"
            disabled={isPending || !feeTypeId || targetCount === 0}
          >
            {isPending ? "Memproses..." : "Buat Tagihan Massal"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// =============================================================================
// Modal Kuitansi Siap Cetak (4.5)
// =============================================================================

interface ReceiptModalProps {
  schoolName: string;
  invoice: InvoiceItem | null;
  payments: PaymentItem[];
  onClose: () => void;
}

export function ReceiptModal({
  schoolName,
  invoice,
  payments,
  onClose,
}: ReceiptModalProps) {
  useEffect(() => {
    if (!invoice) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [invoice, onClose]);

  if (!invoice) return null;

  const invoicePayments = payments.filter((p) => p.invoiceId === invoice.id);
  const remaining = Math.max(0, invoice.amount - invoice.paidAmount);

  return (
    <div
      className="animate-backdrop-fade fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4 print:static print:bg-surface print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="animate-modal-pop w-full max-w-lg rounded-[16px] border border-default bg-surface p-6 shadow-[0_4px_16px_rgba(15,23,42,0.08)] print:border-0 print:shadow-none">
        <div className="flex items-start justify-between border-b border-default pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-soft text-brand-primary print:hidden">
              <Receipt className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="receipt-modal-title"
                className="text-base font-semibold text-text-primary"
              >
                Kuitansi Pembayaran Sekolah
              </h2>
              <p className="text-xs text-secondary">{schoolName}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="print:hidden"
            aria-label="Tutup kuitansi"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="mt-4 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2 rounded-[12px] border border-default bg-subtle p-4 text-xs">
            <div>
              <span className="text-secondary">No. Tagihan</span>
              <p className="font-semibold tabular-nums text-text-primary">
                {invoice.invoiceNumber}
              </p>
            </div>
            <div>
              <span className="text-secondary">Status</span>
              <p className="font-semibold text-text-primary">
                {invoice.status === "paid" ? "Lunas" : "Cicilan"}
              </p>
            </div>
            <div>
              <span className="text-secondary">Nama Siswa / NIS</span>
              <p className="font-semibold text-text-primary">
                {invoice.studentName} ({invoice.studentNis})
              </p>
            </div>
            <div>
              <span className="text-secondary">Kelas</span>
              <p className="font-semibold text-text-primary">
                {invoice.className}
              </p>
            </div>
            <div className="col-span-2">
              <span className="text-secondary">Jenis Tagihan</span>
              <p className="font-semibold text-text-primary">
                {invoice.feeTypeName}
                {invoice.periodMonth ? ` • Periode ${invoice.periodMonth}` : ""}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-secondary">
              Rincian Pembayaran Masuk
            </p>
            {invoicePayments.length === 0 ? (
              <p className="text-xs text-secondary">Belum ada catatan pembayaran.</p>
            ) : (
              <div className="divide-y divide-default rounded-[12px] border border-default">
                {invoicePayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">
                        {formatTanggalJakarta(pay.paidAt)}
                      </p>
                      <p className="text-secondary">
                        {pay.paymentMethod === "cash"
                          ? "Tunai"
                          : pay.paymentMethod === "transfer"
                            ? "Transfer Bank"
                            : "Payment Gateway"}{" "}
                        • Pencatat: {pay.recorderName}
                      </p>
                    </div>
                    <span className="font-semibold tabular-nums text-successtext">
                      {formatRupiah(pay.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5 border-t border-default pt-3 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-secondary">Total Tagihan</span>
              <span className="font-medium text-text-primary">
                {formatRupiah(invoice.amount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-secondary">Total Dibayar</span>
              <span className="font-semibold text-successtext">
                {formatRupiah(invoice.paidAmount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold text-text-primary">Sisa Tagihan</span>
              <span className="font-semibold text-text-primary">
                {formatRupiah(remaining)}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2 print:hidden">
          <Button type="button" variant="outline" size="touch" onClick={onClose}>
            Tutup
          </Button>
          <Button type="button" size="touch" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            Cetak / Simpan PDF
          </Button>
        </div>
      </div>
    </div>
  );
}
