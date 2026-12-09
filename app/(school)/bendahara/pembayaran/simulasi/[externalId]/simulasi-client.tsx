"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRupiah, formatTanggalJakarta } from "@/lib/utils";
import { simulateSandboxWebhookAction } from "../../../actions";

interface SimulasiClientProps {
  schoolName: string;
  sandboxMode: boolean;
  tx: {
    id: string;
    externalId: string;
    provider: string;
    mode: "sandbox" | "production";
    amount: number;
    status: "pending" | "paid" | "failed" | "expired";
    expiresAt: string | null;
    paidAt: string | null;
    invoice: {
      id: string;
      invoiceNumber: string;
      amount: number;
      paidAmount: number;
      status: "unpaid" | "partial" | "paid" | "void";
      feeTypeName: string;
      studentName: string;
      studentNis: string;
      className: string;
    };
  };
}

const TX_STATUS_BADGE: Record<
  "pending" | "paid" | "failed" | "expired",
  { label: string; variant: "warning" | "success" | "danger" | "neutral" }
> = {
  pending: { label: "Menunggu Pembayaran", variant: "warning" },
  paid: { label: "Pembayaran Berhasil", variant: "success" },
  failed: { label: "Pembayaran Gagal", variant: "danger" },
  expired: { label: "Kedaluwarsa", variant: "neutral" },
};

export function SimulasiClient({
  schoolName,
  sandboxMode,
  tx,
}: SimulasiClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
    idempotentReplay?: boolean;
  } | null>(null);

  const badge = TX_STATUS_BADGE[tx.status];

  function handleTrigger(status: "paid" | "failed" | "expired") {
    setFeedback(null);
    startTransition(async () => {
      const res = await simulateSandboxWebhookAction({
        externalId: tx.externalId,
        status,
      });
      setFeedback({
        ok: res.ok,
        message: res.message,
        idempotentReplay: res.idempotentReplay,
      });
      if (res.ok) {
        router.refresh();
      }
    });
  }

  return (
    <main className="animate-fade-slide-up mx-auto flex min-h-screen max-w-3xl flex-col gap-5 px-4 py-8 md:px-8">
      {sandboxMode ? <SandboxBanner /> : null}

      <div className="flex items-center justify-between gap-3">
        <Link
          href="/bendahara"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-default bg-surface px-4 text-sm font-semibold text-text-primary hover:bg-subtle"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Kembali ke Bendahara
        </Link>
        <Badge variant="sandbox">MOCK GATEWAY ({tx.provider})</Badge>
      </div>

      <Card>
        <CardHeader className="border-b border-default pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-soft text-brand-primary">
                <CreditCard className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <CardTitle>Simulasi Pembayaran Gateway (Sandbox)</CardTitle>
                <p className="mt-0.5 text-xs text-secondary">{schoolName}</p>
              </div>
            </div>
            <Badge variant={badge.variant}>{badge.label}</Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 pt-5">
          <div className="grid gap-3 rounded-[12px] border border-default bg-subtle p-4 text-sm sm:grid-cols-2">
            <div>
              <span className="text-xs text-secondary">ID Transaksi Eksternal</span>
              <p className="font-mono text-xs font-semibold tabular-nums text-text-primary">
                {tx.externalId}
              </p>
            </div>
            <div>
              <span className="text-xs text-secondary">Nomor Tagihan</span>
              <p className="font-semibold tabular-nums text-text-primary">
                {tx.invoice.invoiceNumber}
              </p>
            </div>
            <div>
              <span className="text-xs text-secondary">Siswa / Kelas</span>
              <p className="font-semibold text-text-primary">
                {tx.invoice.studentName} ({tx.invoice.className})
              </p>
            </div>
            <div>
              <span className="text-xs text-secondary">Jenis Biaya</span>
              <p className="font-medium text-text-primary">
                {tx.invoice.feeTypeName}
              </p>
            </div>
            <div>
              <span className="text-xs text-secondary">Nominal Simulasi</span>
              <p className="text-[20px] font-semibold tabular-nums text-brand-primary">
                {formatRupiah(tx.amount)}
              </p>
            </div>
            <div>
              <span className="text-xs text-secondary">Terbayar Saat Ini</span>
              <p className="font-semibold tabular-nums text-text-primary">
                {formatRupiah(tx.invoice.paidAmount)} /{" "}
                {formatRupiah(tx.invoice.amount)}
              </p>
              {tx.paidAt ? (
                <p className="text-xs text-successtext">
                  Dibayar: {formatTanggalJakarta(tx.paidAt)}
                </p>
              ) : null}
            </div>
          </div>

          {feedback ? (
            <div
              role="status"
              className={`rounded-[12px] border border-default px-4 py-3 text-sm ${
                feedback.ok
                  ? "bg-successbg text-successtext"
                  : "bg-dangerbg text-dangertext"
              }`}
            >
              {feedback.message}
            </div>
          ) : null}

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-secondary">
              Pilih Hasil Simulasi Webhook (Ditandatangani HMAC-SHA256)
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Button
                type="button"
                size="touch"
                disabled={isPending}
                onClick={() => handleTrigger("paid")}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Simulasi Bayar Berhasil
              </Button>
              <Button
                type="button"
                variant="danger"
                size="touch"
                disabled={isPending}
                onClick={() => handleTrigger("failed")}
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                Simulasi Gagal
              </Button>
              <Button
                type="button"
                variant="outline"
                size="touch"
                disabled={isPending}
                onClick={() => handleTrigger("expired")}
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                Simulasi Kedaluwarsa
              </Button>
            </div>
            <p className="text-xs text-secondary">
              Mengklik &quot;Simulasi Bayar Berhasil&quot; lebih dari sekali menguji idempotensi webhook: transaksi hanya dicatat 1 kali ke tabel payments.
            </p>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
