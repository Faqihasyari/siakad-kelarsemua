"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  BarChart3,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  Layers,
  LayoutDashboard,
  Link2,
  LogOut,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { type BendaharaDashboardData } from "@/lib/finance";
import { cn, formatRupiah, formatTanggalJakarta } from "@/lib/utils";
import {
  createPaymentLinkAction,
  deleteFeeTypeAction,
  upsertFeeTypeAction,
  voidInvoiceAction,
} from "./actions";
import {
  GenerateInvoicesModal,
  ReceiptModal,
  RecordPaymentDrawer,
} from "./invoice-drawers";

type BendaharaTab = "dashboard" | "invoices" | "fee_types" | "reports";
type TimeWindow = "today" | "7d" | "month" | "semester" | "year" | "all";
type InvoiceStatusFilter = "all" | "unpaid" | "partial" | "paid" | "void";

interface BendaharaClientProps {
  schoolName: string;
  treasurerName: string;
  treasurerEmail: string;
  subscriptionStatus: string;
  sandboxMode: boolean;
  data: BendaharaDashboardData;
}

const NAV_ITEMS: Array<{
  id: BendaharaTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "dashboard", label: "Ringkasan Keuangan", icon: LayoutDashboard },
  { id: "invoices", label: "Daftar Tagihan", icon: FileText },
  { id: "fee_types", label: "Jenis Biaya", icon: Layers },
  { id: "reports", label: "Laporan & Tunggakan", icon: BarChart3 },
];

const TIME_TABS: Array<{ id: TimeWindow; label: string }> = [
  { id: "today", label: "HARI INI" },
  { id: "7d", label: "7 HARI" },
  { id: "month", label: "BULAN INI" },
  { id: "semester", label: "SEMESTER" },
  { id: "year", label: "TAHUN INI" },
  { id: "all", label: "SEMUA DATA" },
];

const INVOICE_BADGE: Record<
  "unpaid" | "partial" | "paid" | "void",
  { label: string; variant: "danger" | "warning" | "success" | "neutral" }
> = {
  unpaid: { label: "Belum Bayar", variant: "danger" },
  partial: { label: "Cicilan", variant: "warning" },
  paid: { label: "Lunas", variant: "success" },
  void: { label: "Dibatalkan", variant: "neutral" },
};

const METHOD_LABELS: Record<"cash" | "transfer" | "gateway", string> = {
  cash: "Tunai",
  transfer: "Transfer Bank",
  gateway: "Payment Gateway",
};

function isWithinTimeWindow(isoString: string, window: TimeWindow): boolean {
  if (window === "all") return true;
  const date = new Date(isoString);
  const now = new Date();

  const jakartaToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(now);
  const targetDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(date);

  if (window === "today") return targetDay === jakartaToday;

  const diffDays = (now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24);
  if (window === "7d") return diffDays <= 7;
  if (window === "month") return targetDay.slice(0, 7) === jakartaToday.slice(0, 7);
  if (window === "semester") return diffDays <= 183;
  return targetDay.slice(0, 4) === jakartaToday.slice(0, 4);
}

export function BendaharaClient({
  schoolName,
  treasurerName,
  treasurerEmail,
  subscriptionStatus,
  sandboxMode,
  data,
}: BendaharaClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<BendaharaTab>("dashboard");
  const [timeWindow, setTimeWindow] = useState<TimeWindow>("month");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  // Filter Tagihan (02A)
  const [searchQuery, setSearchQuery] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState("all");
  const [feeTypeFilter, setFeeTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>("all");

  // Modal & Drawer
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [paymentDrawerInvoice, setPaymentDrawerInvoice] = useState<
    BendaharaDashboardData["invoices"][number] | null
  >(null);
  const [receiptInvoice, setReceiptInvoice] = useState<
    BendaharaDashboardData["invoices"][number] | null
  >(null);

  // Form Jenis Biaya (4.1)
  const [feeFormId, setFeeFormId] = useState<string | undefined>(undefined);
  const [feeName, setFeeName] = useState("");
  const [feeAmount, setFeeAmount] = useState("");
  const [feeCycle, setFeeCycle] = useState<"monthly" | "one_time">("monthly");

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    for (const inv of data.invoices) {
      if (inv.periodMonth) set.add(inv.periodMonth);
    }
    return [...set].sort().reverse();
  }, [data.invoices]);

  const dashboardMetrics = useMemo(() => {
    const periodPayments = data.payments.filter((p) =>
      isWithinTimeWindow(p.paidAt, timeWindow)
    );
    const totalPeriodIncome = periodPayments.reduce((s, p) => s + p.amount, 0);

    const activeInvoices = data.invoices.filter((inv) => inv.status !== "void");
    const totalBilled = activeInvoices.reduce((s, inv) => s + inv.amount, 0);
    const totalPaidAll = activeInvoices.reduce(
      (s, inv) => s + inv.paidAmount,
      0
    );
    const totalArrears = activeInvoices
      .filter((inv) => inv.status === "unpaid" || inv.status === "partial")
      .reduce((s, inv) => s + (inv.amount - inv.paidAmount), 0);

    const collectionRate =
      totalBilled > 0
        ? ((totalPaidAll / totalBilled) * 100).toFixed(1).replace(".", ",")
        : "0";

    const byMethod = { cash: 0, transfer: 0, gateway: 0 };
    for (const p of periodPayments) {
      byMethod[p.paymentMethod] += p.amount;
    }

    // Tren 6 periode terakhir (dari tagihan)
    const monthBuckets = new Map<
      string,
      { label: string; paid: number; remaining: number }
    >();
    for (const inv of activeInvoices) {
      const key = inv.periodMonth ?? "Non-Bulanan";
      const prev = monthBuckets.get(key) ?? { label: key, paid: 0, remaining: 0 };
      prev.paid += inv.paidAmount;
      prev.remaining += Math.max(0, inv.amount - inv.paidAmount);
      monthBuckets.set(key, prev);
    }
    const trendSeries = [...monthBuckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([, val]) => val);

    const maxTrendValue = Math.max(
      1,
      ...trendSeries.map((t) => Math.max(t.paid, t.remaining))
    );

    return {
      periodPayments,
      totalPeriodIncome,
      totalArrears,
      collectionRate,
      byMethod,
      trendSeries,
      maxTrendValue,
      activeInvoiceCount: activeInvoices.length,
    };
  }, [data.invoices, data.payments, timeWindow]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.invoices.filter((inv) => {
      if (classFilter !== "all" && inv.classId !== classFilter) return false;
      if (periodFilter !== "all") {
        if (periodFilter === "one_time" && inv.periodMonth !== null) {
          return false;
        }
        if (periodFilter !== "one_time" && inv.periodMonth !== periodFilter) {
          return false;
        }
      }
      if (feeTypeFilter !== "all" && inv.feeTypeId !== feeTypeFilter) {
        return false;
      }
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.studentName.toLowerCase().includes(q) ||
        inv.studentNis.toLowerCase().includes(q) ||
        inv.feeTypeName.toLowerCase().includes(q)
      );
    });
  }, [
    data.invoices,
    classFilter,
    periodFilter,
    feeTypeFilter,
    statusFilter,
    searchQuery,
  ]);

  const reportSummaries = useMemo(() => {
    const arrearsByClass = new Map<
      string,
      { className: string; unpaidCount: number; arrearsAmount: number }
    >();
    const incomeByFeeType = new Map<
      string,
      { feeTypeName: string; billed: number; paid: number }
    >();

    for (const inv of data.invoices) {
      if (inv.status === "void") continue;

      const feeRow = incomeByFeeType.get(inv.feeTypeId) ?? {
        feeTypeName: inv.feeTypeName,
        billed: 0,
        paid: 0,
      };
      feeRow.billed += inv.amount;
      feeRow.paid += inv.paidAmount;
      incomeByFeeType.set(inv.feeTypeId, feeRow);

      if (inv.status === "unpaid" || inv.status === "partial") {
        const clsRow = arrearsByClass.get(inv.classId) ?? {
          className: inv.className,
          unpaidCount: 0,
          arrearsAmount: 0,
        };
        clsRow.unpaidCount += 1;
        clsRow.arrearsAmount += Math.max(0, inv.amount - inv.paidAmount);
        arrearsByClass.set(inv.classId, clsRow);
      }
    }

    return {
      arrearsByClass: [...arrearsByClass.values()].sort(
        (a, b) => b.arrearsAmount - a.arrearsAmount
      ),
      incomeByFeeType: [...incomeByFeeType.values()],
    };
  }, [data.invoices]);

  function handleSaveFeeType(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertFeeTypeAction({
        id: feeFormId,
        name: feeName,
        defaultAmount: Number.parseInt(feeAmount, 10) || 0,
        billingCycle: feeCycle,
      });
      setFeedback(res);
      if (res.ok) {
        setFeeFormId(undefined);
        setFeeName("");
        setFeeAmount("");
        setFeeCycle("monthly");
        router.refresh();
      }
    });
  }

  function handleCreateLink(invoiceId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await createPaymentLinkAction(invoiceId);
      setFeedback({ ok: res.ok, message: res.message });
      if (res.ok) {
        router.refresh();
      }
    });
  }

  function handleVoidInvoice(invoiceId: string, invoiceNumber: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await voidInvoiceAction(invoiceId);
      setFeedback({
        ok: res.ok,
        message: res.ok
          ? `Tagihan ${invoiceNumber} dibatalkan (Void) dan dikunci.`
          : res.message,
      });
      if (res.ok) {
        router.refresh();
      }
    });
  }

  return (
    <div className="flex min-h-screen bg-canvas text-text-primary">
      {/* Slim Icon-Only Sidebar (72px, 01 - Dashboard Bendahara) */}
      <aside className="hidden w-[72px] shrink-0 flex-col items-center justify-between border-r border-default bg-surface py-5 md:flex print:hidden">
        <div className="flex flex-col items-center gap-6">
          <div
            title={`${schoolName} • Bendahara`}
            className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-brand-primary text-sm font-semibold text-surface"
          >
            <Landmark className="h-5 w-5" aria-hidden="true" />
          </div>

          <nav aria-label="Navigasi Bendahara" className="flex flex-col gap-3">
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
        <header className="border-b border-default bg-surface px-4 py-4 md:px-8 print:hidden">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[20px] font-semibold text-text-primary">
                  Keuangan & Tagihan SPP Bendahara
                </h1>
                <Badge variant="info">{schoolName}</Badge>
                <Badge
                  variant={data.onlinePaymentEnabled ? "success" : "neutral"}
                >
                  {data.onlinePaymentEnabled
                    ? "Payment Gateway Aktif"
                    : "Payment Gateway Nonaktif"}
                </Badge>
                <Badge variant="neutral">Status: {subscriptionStatus}</Badge>
              </div>
              <p className="text-xs text-secondary">
                {treasurerName} ({treasurerEmail})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/bendahara/report?format=xlsx"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-default bg-surface px-3.5 py-2 text-sm font-semibold text-text-primary hover:bg-subtle"
              >
                <Download className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                Ekspor Excel
              </a>
              <Button
                type="button"
                size="touch"
                onClick={() => setIsGenerateOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Generate Tagihan
              </Button>
              <form action={logoutAction} className="md:hidden">
                <Button type="submit" variant="outline" size="touch">
                  Keluar
                </Button>
              </form>
            </div>
          </div>

          <nav
            aria-label="Menu Bendahara Mobile"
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

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 md:px-8 print:hidden">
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
                aria-label="Tutup notifikasi"
                className="rounded p-1 hover:bg-surface/40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {/* TAB 1: Dashboard Bendahara (01 - Dashboard Bendahara) */}
          {activeTab === "dashboard" ? (
            <div className="animate-fade-slide-up space-y-5">
              {/* SegmentedTabs Periode Waktu */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Filter periode pemasukan"
                  className="flex flex-wrap gap-1 rounded-[8px] border border-default bg-subtle p-1"
                >
                  {TIME_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={timeWindow === tab.id}
                      type="button"
                      onClick={() => setTimeWindow(tab.id)}
                      className={cn(
                        "min-h-[36px] rounded-[6px] px-3 text-xs font-semibold transition-colors",
                        timeWindow === tab.id
                          ? "bg-surface text-brand-primary shadow-xs"
                          : "text-secondary hover:text-text-primary"
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="touch"
                  onClick={() => setActiveTab("invoices")}
                >
                  Buka Daftar Tagihan
                </Button>
              </div>

              {/* Grid KPI 2x2 (01 - Dashboard Bendahara) */}
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
                      PEMASUKAN TERPERIODE
                    </span>
                    <CardTitle className="text-[28px] tabular-nums text-text-primary">
                      {formatRupiah(dashboardMetrics.totalPeriodIncome)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-secondary tabular-nums">
                    Dari {dashboardMetrics.periodPayments.length} transaksi masuk terverifikasi
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
                      TOTAL TUNGGAKAN AKTIF
                    </span>
                    <CardTitle className="text-[28px] tabular-nums text-dangertext">
                      {formatRupiah(dashboardMetrics.totalArrears)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-secondary">
                    Sisa tagihan berstatus Belum Bayar & Cicilan
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
                      RASIO PELUNASAN TAGIHAN
                    </span>
                    <CardTitle className="text-[28px] tabular-nums text-brand-primary">
                      {dashboardMetrics.collectionRate}%
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-secondary tabular-nums">
                    Berdasarkan {dashboardMetrics.activeInvoiceCount} tagihan aktif (non-void)
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
                      TOTAL TRANSAKSI TERPERIODE
                    </span>
                    <CardTitle className="text-[28px] tabular-nums text-text-primary">
                      {dashboardMetrics.periodPayments.length}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-secondary">
                    Gabungan tunai, transfer bank, dan gateway sandbox
                  </CardContent>
                </Card>
              </div>

              {/* Grafik Tren & Komposisi Metode Bayar */}
              <div className="grid gap-5 lg:grid-cols-12">
                <Card className="lg:col-span-7">
                  <CardHeader>
                    <CardTitle>Tren Pelunasan vs Tunggakan per Periode</CardTitle>
                    <p className="text-xs text-secondary">
                      Perbandingan nominal terbayar dengan sisa tunggakan per bulan
                    </p>
                  </CardHeader>
                  <CardContent>
                    {dashboardMetrics.trendSeries.length === 0 ? (
                      <div className="py-10 text-center text-xs text-secondary">
                        Belum ada data tagihan untuk ditampilkan pada grafik tren.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex items-center gap-4 text-xs">
                          <span className="flex items-center gap-1.5 font-medium text-text-primary">
                            <span className="h-3 w-3 rounded-[3px] bg-brand-primary" />
                            Terbayar
                          </span>
                          <span className="flex items-center gap-1.5 font-medium text-secondary">
                            <span className="h-3 w-3 rounded-[3px] bg-chart" />
                            Sisa Tunggakan
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
                          {dashboardMetrics.trendSeries.map((bucket) => {
                            const paidH = Math.max(
                              6,
                              Math.round(
                                (bucket.paid / dashboardMetrics.maxTrendValue) * 120
                              )
                            );
                            const remH = Math.max(
                              6,
                              Math.round(
                                (bucket.remaining /
                                  dashboardMetrics.maxTrendValue) *
                                  120
                              )
                            );
                            return (
                              <div
                                key={bucket.label}
                                className="flex flex-col items-center gap-2 rounded-[12px] border border-default bg-subtle p-3"
                              >
                                <div className="flex h-[128px] items-end gap-1.5">
                                  <div
                                    title={`Terbayar: ${formatRupiah(bucket.paid)}`}
                                    className="w-5 rounded-t-[4px] bg-brand-primary"
                                    style={{ height: `${paidH}px` }}
                                  />
                                  <div
                                    title={`Tunggakan: ${formatRupiah(bucket.remaining)}`}
                                    className="w-5 rounded-t-[4px] bg-chart"
                                    style={{ height: `${remH}px` }}
                                  />
                                </div>
                                <span className="text-xs font-semibold tabular-nums text-text-primary">
                                  {bucket.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="lg:col-span-5">
                  <CardHeader>
                    <CardTitle>Komposisi Metode Pembayaran</CardTitle>
                    <p className="text-xs text-secondary">
                      Distribusi pemasukan berdasarkan saluran pembayaran
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {(["cash", "transfer", "gateway"] as const).map((method) => {
                      const amount = dashboardMetrics.byMethod[method];
                      const pct =
                        dashboardMetrics.totalPeriodIncome > 0
                          ? Math.round(
                              (amount / dashboardMetrics.totalPeriodIncome) * 100
                            )
                          : 0;
                      return (
                        <div key={method} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="font-semibold text-text-primary">
                              {METHOD_LABELS[method]}
                            </span>
                            <span className="text-secondary">
                              {formatRupiah(amount)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-chartsoft">
                            <div
                              className="h-full rounded-full bg-brand-primary transition-all duration-300 ease-out"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              </div>

              {/* Aktivitas Pembayaran Terbaru */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Aktivitas Pembayaran Terbaru</CardTitle>
                    <p className="mt-1 text-xs text-secondary">
                      Transaksi terbaru dari kasir manual maupun webhook gateway sandbox
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab("invoices")}
                  >
                    Kelola Tagihan
                  </Button>
                </CardHeader>
                <CardContent className="p-0">
                  {data.payments.length === 0 ? (
                    <div className="px-6 py-10 text-center text-sm text-secondary">
                      Belum ada riwayat pembayaran tercatat.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead className="border-y border-default bg-subtle text-xs text-secondary">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Tanggal</th>
                            <th className="px-5 py-3 font-semibold">Siswa / Tagihan</th>
                            <th className="px-5 py-3 font-semibold">Metode</th>
                            <th className="px-5 py-3 font-semibold">Pencatat</th>
                            <th className="px-5 py-3 font-semibold text-right">
                              Nominal
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default">
                          {data.payments.slice(0, 8).map((pay) => (
                            <tr key={pay.id}>
                              <td className="px-5 py-3 text-xs tabular-nums text-secondary">
                                {formatTanggalJakarta(pay.paidAt)}
                              </td>
                              <td className="px-5 py-3">
                                <p className="font-semibold text-text-primary">
                                  {pay.studentName} ({pay.className})
                                </p>
                                <p className="text-xs tabular-nums text-secondary">
                                  {pay.invoiceNumber} • {pay.feeTypeName}
                                </p>
                              </td>
                              <td className="px-5 py-3">
                                <Badge variant="info">
                                  {METHOD_LABELS[pay.paymentMethod]}
                                </Badge>
                              </td>
                              <td className="px-5 py-3 text-xs text-secondary">
                                {pay.recorderName}
                              </td>
                              <td className="px-5 py-3 text-right font-semibold tabular-nums text-successtext">
                                {formatRupiah(pay.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}

          {/* TAB 2: Daftar Tagihan & Payment Sandbox (02A) */}
          {activeTab === "invoices" ? (
            <Card className="animate-fade-slide-up">
              <CardHeader className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle>Daftar Tagihan Siswa & Pembayaran</CardTitle>
                    <p className="mt-1 text-xs text-secondary">
                      Catat pembayaran tunai/transfer, buat link payment gateway sandbox, cetak kuitansi, atau batalkan tagihan
                    </p>
                  </div>
                  <span className="text-xs tabular-nums text-secondary">
                    Menampilkan {filteredInvoices.length} dari{" "}
                    {data.invoices.length} tagihan
                  </span>
                </div>

                {/* Filter Bar */}
                <div className="grid gap-3 md:grid-cols-12">
                  <div className="relative md:col-span-4">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
                      aria-hidden="true"
                    />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari no. invoice, NIS, atau nama siswa..."
                      className="pl-9"
                    />
                  </div>

                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    aria-label="Filter kelas tagihan"
                    className="h-11 rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary md:col-span-2"
                  >
                    <option value="all">Semua Kelas</option>
                    {data.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Kelas {c.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={periodFilter}
                    onChange={(e) => setPeriodFilter(e.target.value)}
                    aria-label="Filter bulan periode"
                    className="h-11 rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary md:col-span-2"
                  >
                    <option value="all">Semua Periode</option>
                    <option value="one_time">Non-Bulanan</option>
                    {availablePeriods.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>

                  <select
                    value={feeTypeFilter}
                    onChange={(e) => setFeeTypeFilter(e.target.value)}
                    aria-label="Filter jenis biaya"
                    className="h-11 rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary md:col-span-2"
                  >
                    <option value="all">Semua Biaya</option>
                    {data.feeTypes.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as InvoiceStatusFilter)
                    }
                    aria-label="Filter status tagihan"
                    className="h-11 rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary md:col-span-2"
                  >
                    <option value="all">Semua Status</option>
                    <option value="unpaid">Belum Bayar</option>
                    <option value="partial">Cicilan</option>
                    <option value="paid">Lunas</option>
                    <option value="void">Dibatalkan (Void)</option>
                  </select>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                {filteredInvoices.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-[12px] border border-default bg-subtle text-secondary">
                      <Wallet className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <p className="mt-3 text-base font-semibold text-text-primary">
                      Belum ada tagihan untuk filter terpilih
                    </p>
                    <p className="mt-1 max-w-md text-xs text-secondary">
                      Buat jenis biaya terlebih dahulu lalu jalankan Generate Tagihan Massal untuk menerbitkan tagihan siswa.
                    </p>
                    <Button
                      type="button"
                      size="touch"
                      className="mt-4"
                      onClick={() => setIsGenerateOpen(true)}
                    >
                      Generate Tagihan Bulan Ini
                    </Button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead className="border-y border-default bg-subtle text-xs text-secondary">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Invoice</th>
                          <th className="px-4 py-3 font-semibold">Siswa / Kelas</th>
                          <th className="px-4 py-3 font-semibold">Biaya & Periode</th>
                          <th className="px-4 py-3 font-semibold text-right">
                            Tagihan
                          </th>
                          <th className="px-4 py-3 font-semibold text-right">
                            Sisa
                          </th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold text-right">
                            Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default">
                        {filteredInvoices.map((inv) => {
                          const badge = INVOICE_BADGE[inv.status];
                          const remaining =
                            inv.status === "void"
                              ? 0
                              : Math.max(0, inv.amount - inv.paidAmount);
                          const isPayable =
                            inv.status === "unpaid" || inv.status === "partial";
                          const pendingSimId =
                            inv.latestTransaction?.status === "pending"
                              ? inv.latestTransaction.externalId
                              : null;

                          return (
                            <tr
                              key={inv.id}
                              className={cn(
                                "transition-colors hover:bg-subtle/60",
                                inv.status === "void" && "opacity-75"
                              )}
                            >
                              <td className="px-4 py-3.5 font-mono text-xs font-semibold tabular-nums text-text-primary">
                                {inv.invoiceNumber}
                              </td>
                              <td className="px-4 py-3.5">
                                <p className="font-semibold text-text-primary">
                                  {inv.studentName}
                                </p>
                                <p className="text-xs tabular-nums text-secondary">
                                  NIS {inv.studentNis} • Kelas {inv.className}
                                </p>
                              </td>
                              <td className="px-4 py-3.5 text-xs">
                                <p className="font-medium text-text-primary">
                                  {inv.feeTypeName}
                                </p>
                                <p className="tabular-nums text-secondary">
                                  {inv.periodMonth ?? "Sekali Bayar"}
                                </p>
                              </td>
                              <td className="px-4 py-3.5 text-right tabular-nums text-text-primary">
                                {formatRupiah(inv.amount)}
                              </td>
                              <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-text-primary">
                                {formatRupiah(remaining)}
                              </td>
                              <td className="px-4 py-3.5">
                                <Badge variant={badge.variant}>{badge.label}</Badge>
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                {inv.status === "void" ? (
                                  <span className="inline-flex items-center gap-1 rounded-[8px] border border-default bg-neutralbg px-2.5 py-1.5 text-xs font-semibold text-neutraltext">
                                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                    Terkunci (Void)
                                  </span>
                                ) : (
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                    {isPayable ? (
                                      <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => setPaymentDrawerInvoice(inv)}
                                      >
                                        Catat Bayar
                                      </Button>
                                    ) : null}

                                    {isPayable && data.onlinePaymentEnabled ? (
                                      pendingSimId ? (
                                        <Link
                                          href={`/bendahara/pembayaran/simulasi/${pendingSimId}`}
                                          className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-soft px-2.5 text-xs font-semibold text-brand-primary hover:bg-chartsoft"
                                        >
                                          <ExternalLink className="h-3.5 w-3.5" />
                                          Simulasi
                                        </Link>
                                      ) : (
                                        <Button
                                          type="button"
                                          variant="secondary"
                                          size="sm"
                                          disabled={isPending}
                                          onClick={() => handleCreateLink(inv.id)}
                                        >
                                          <Link2 className="h-3.5 w-3.5" />
                                          Link Bayar
                                        </Button>
                                      )
                                    ) : null}

                                    {inv.paidAmount > 0 ? (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setReceiptInvoice(inv)}
                                      >
                                        <Receipt className="h-3.5 w-3.5" />
                                        Kuitansi
                                      </Button>
                                    ) : null}

                                    {inv.status === "unpaid" &&
                                    inv.paidAmount === 0 ? (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={isPending}
                                        onClick={() =>
                                          handleVoidInvoice(
                                            inv.id,
                                            inv.invoiceNumber
                                          )
                                        }
                                      >
                                        Void
                                      </Button>
                                    ) : null}
                                  </div>
                                )}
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
          ) : null}

          {/* TAB 3: Jenis Biaya (4.1) */}
          {activeTab === "fee_types" ? (
            <div className="animate-fade-slide-up grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Master Jenis Biaya Sekolah</CardTitle>
                    <p className="mt-1 text-xs text-secondary">
                      Atur jenis tagihan bulanan (SPP) atau sekali bayar (uang buku/gedung)
                    </p>
                  </div>
                  <Badge variant="neutral" className="tabular-nums">
                    {data.feeTypes.length} jenis biaya
                  </Badge>
                </CardHeader>
                <CardContent className="p-0">
                  {data.feeTypes.length === 0 ? (
                    <div className="px-6 py-10 text-center text-sm text-secondary">
                      Belum ada jenis biaya terdaftar.
                    </div>
                  ) : (
                    <table className="w-full border-collapse text-left text-sm">
                      <thead className="border-y border-default bg-subtle text-xs text-secondary">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Nama Biaya</th>
                          <th className="px-5 py-3 font-semibold">Siklus</th>
                          <th className="px-5 py-3 font-semibold text-right">
                            Nominal Default
                          </th>
                          <th className="px-5 py-3 font-semibold text-right">
                            Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default">
                        {data.feeTypes.map((ft) => (
                          <tr key={ft.id}>
                            <td className="px-5 py-3 font-semibold text-text-primary">
                              {ft.name}
                            </td>
                            <td className="px-5 py-3">
                              <Badge variant="info">
                                {ft.billingCycle === "monthly"
                                  ? "Bulanan"
                                  : "Sekali Bayar"}
                              </Badge>
                            </td>
                            <td className="px-5 py-3 text-right font-medium tabular-nums text-text-primary">
                              {formatRupiah(ft.defaultAmount)}
                            </td>
                            <td className="px-5 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setFeeFormId(ft.id);
                                    setFeeName(ft.name);
                                    setFeeAmount(String(ft.defaultAmount));
                                    setFeeCycle(ft.billingCycle);
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Ubah
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={isPending || ft.invoiceCount > 0}
                                  onClick={() =>
                                    startTransition(async () => {
                                      const res = await deleteFeeTypeAction(
                                        ft.id
                                      );
                                      setFeedback(res);
                                      if (res.ok) router.refresh();
                                    })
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
                    {feeFormId ? "Ubah Jenis Biaya" : "Tambah Jenis Biaya Baru"}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveFeeType} className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-secondary">
                        Nama Jenis Biaya
                      </label>
                      <Input
                        required
                        value={feeName}
                        onChange={(e) => setFeeName(e.target.value)}
                        placeholder="Contoh: SPP Bulanan"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-secondary">
                        Nominal Default (Rp)
                      </label>
                      <Input
                        type="number"
                        required
                        min={1000}
                        step={1}
                        value={feeAmount}
                        onChange={(e) => setFeeAmount(e.target.value)}
                        placeholder="Contoh: 350000"
                        className="tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-secondary">
                        Siklus Penagihan
                      </label>
                      <select
                        value={feeCycle}
                        onChange={(e) =>
                          setFeeCycle(e.target.value as "monthly" | "one_time")
                        }
                        className="h-11 w-full rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary"
                      >
                        <option value="monthly">Bulanan (Per Bulan)</option>
                        <option value="one_time">Sekali Bayar (Non-Bulanan)</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" size="touch" disabled={isPending}>
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {feeFormId ? "Simpan Perubahan" : "Simpan Jenis Biaya"}
                      </Button>
                      {feeFormId ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="touch"
                          onClick={() => {
                            setFeeFormId(undefined);
                            setFeeName("");
                            setFeeAmount("");
                            setFeeCycle("monthly");
                          }}
                        >
                          Batal
                        </Button>
                      ) : null}
                    </div>
                  </form>
                </CardContent>
              </Card>
            </div>
          ) : null}

          {/* TAB 4: Laporan Pemasukan & Tunggakan (4.6) */}
          {activeTab === "reports" ? (
            <div className="animate-fade-slide-up space-y-5">
              <Card>
                <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
                  <div>
                    <CardTitle>Unduh Laporan Keuangan Sekolah</CardTitle>
                    <p className="mt-1 text-xs text-secondary">
                      Berisi ringkasan tagihan, tunggakan, dan riwayat seluruh transaksi masuk
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="/api/bendahara/report?format=xlsx"
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] bg-brand-primary px-4 py-2 text-sm font-semibold text-surface hover:bg-brand-primary/90"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Unduh Excel (.xlsx)
                    </a>
                    <a
                      href="/api/bendahara/report?format=csv"
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-default bg-surface px-4 py-2 text-sm font-semibold text-text-primary hover:bg-subtle"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Unduh CSV
                    </a>
                  </div>
                </CardHeader>
              </Card>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Tunggakan per Kelas</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    {reportSummaries.arrearsByClass.length === 0 ? (
                      <div className="px-6 py-8 text-center text-sm text-secondary">
                        Tidak ada tunggakan aktif saat ini.
                      </div>
                    ) : (
                      <table className="w-full border-collapse text-left text-sm">
                        <thead className="border-y border-default bg-subtle text-xs text-secondary">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Kelas</th>
                            <th className="px-5 py-3 font-semibold text-right">
                              Tagihan Belum Lunas
                            </th>
                            <th className="px-5 py-3 font-semibold text-right">
                              Total Tunggakan
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default">
                          {reportSummaries.arrearsByClass.map((row) => (
                            <tr key={row.className}>
                              <td className="px-5 py-3 font-semibold text-text-primary">
                                Kelas {row.className}
                              </td>
                              <td className="px-5 py-3 text-right tabular-nums text-secondary">
                                {row.unpaidCount}
                              </td>
                              <td className="px-5 py-3 text-right font-semibold tabular-nums text-dangertext">
                                {formatRupiah(row.arrearsAmount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Realisasi Pemasukan per Jenis Biaya</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    {reportSummaries.incomeByFeeType.length === 0 ? (
                      <div className="px-6 py-8 text-center text-sm text-secondary">
                        Belum ada tagihan diterbitkan.
                      </div>
                    ) : (
                      <table className="w-full border-collapse text-left text-sm">
                        <thead className="border-y border-default bg-subtle text-xs text-secondary">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Jenis Biaya</th>
                            <th className="px-5 py-3 font-semibold text-right">
                              Total Ditagih
                            </th>
                            <th className="px-5 py-3 font-semibold text-right">
                              Total Masuk
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default">
                          {reportSummaries.incomeByFeeType.map((row) => (
                            <tr key={row.feeTypeName}>
                              <td className="px-5 py-3 font-semibold text-text-primary">
                                {row.feeTypeName}
                              </td>
                              <td className="px-5 py-3 text-right tabular-nums text-secondary">
                                {formatRupiah(row.billed)}
                              </td>
                              <td className="px-5 py-3 text-right font-semibold tabular-nums text-successtext">
                                {formatRupiah(row.paid)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : null}
        </main>
      </div>

      {/* Modals & Drawers */}
      <GenerateInvoicesModal
        key={isGenerateOpen ? "generate-open" : "generate-closed"}
        open={isGenerateOpen}
        onClose={() => setIsGenerateOpen(false)}
        data={data}
        onResult={setFeedback}
      />

      <RecordPaymentDrawer
        key={paymentDrawerInvoice?.id ?? "drawer-closed"}
        invoice={paymentDrawerInvoice}
        onClose={() => setPaymentDrawerInvoice(null)}
        onResult={setFeedback}
      />

      <ReceiptModal
        schoolName={schoolName}
        invoice={receiptInvoice}
        payments={data.payments}
        onClose={() => setReceiptInvoice(null)}
      />
    </div>
  );
}
