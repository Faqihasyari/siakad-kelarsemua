"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { type SubscriptionStatus } from "@prisma/client";
import { logoutAction } from "@/app/(auth)/actions";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type FeatureFlagName, type FeatureFlags } from "@/lib/db";
import {
  type SuperAdminAuditItem,
  type SuperAdminSchoolItem,
} from "@/lib/super-admin";
import { cn } from "@/lib/utils";
import {
  createSchoolAction,
  type SuperAdminActionResult,
  updateSchoolSettingsAction,
} from "./actions";

interface SuperAdminClientProps {
  initialSchools: SuperAdminSchoolItem[];
  initialAuditLogs: SuperAdminAuditItem[];
  adminEmail: string;
  sandboxMode: boolean;
}

type NavTab = "schools" | "subscriptions" | "audit";

const STATUS_META: Record<
  SubscriptionStatus,
  { label: string; badgeVariant: "success" | "warning" | "danger" | "neutral" }
> = {
  active: { label: "Aktif", badgeVariant: "success" },
  trial: { label: "Trial", badgeVariant: "warning" },
  suspended: { label: "Ditangguhkan", badgeVariant: "danger" },
  expired: { label: "Kedaluwarsa", badgeVariant: "neutral" },
};

const FLAG_ITEMS: Array<{
  key: FeatureFlagName;
  title: string;
  description: string;
  isPlaceholder?: boolean;
}> = [
  {
    key: "whatsapp_notification",
    title: "WA Gateway (whatsapp_notification)",
    description: "Sandbox aktif • fallback wa.me selalu tersedia",
  },
  {
    key: "online_payment_gateway",
    title: "Payment Gateway (online_payment_gateway)",
    description: "Link bayar & simulasi webhook idempoten aktif",
  },
  {
    key: "tahfidz_module",
    title: "Modul Tahfidz (tahfidz_module)",
    description: "Placeholder MVP (modul belum tersedia)",
    isPlaceholder: true,
  },
  {
    key: "ppdb_online",
    title: "PPDB Online (ppdb_online)",
    description: "Placeholder MVP (modul belum tersedia)",
    isPlaceholder: true,
  },
];

function formatAuditTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function formatActiveFlagsSummary(school: SuperAdminSchoolItem): {
  text: string;
  tone: "primary" | "default" | "danger" | "muted";
} {
  if (school.subscriptionStatus === "suspended") {
    return { text: "Diblokir (Suspended)", tone: "danger" };
  }
  if (school.subscriptionStatus === "expired") {
    return { text: "Diblokir (Expired)", tone: "muted" };
  }
  const activeLabels: string[] = [];
  if (school.featureFlags.whatsapp_notification) activeLabels.push("WA Gateway");
  if (school.featureFlags.online_payment_gateway) activeLabels.push("Payment");
  if (activeLabels.length === 0) {
    return { text: "Standar (Flag Nonaktif)", tone: "default" };
  }
  return {
    text: activeLabels.join(" • "),
    tone: activeLabels.length > 1 ? "primary" : "default",
  };
}

function slugifySchoolName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);
}

const initialCreateState: SuperAdminActionResult = { ok: false, message: "" };

export function SuperAdminClient({
  initialSchools,
  initialAuditLogs,
  adminEmail,
  sandboxMode,
}: SuperAdminClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<NavTab>("schools");
  const [statusFilter, setStatusFilter] = useState<"all" | SubscriptionStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    initialSchools[0]?.id ?? ""
  );

  // State panel edit tenant kanan
  const selectedSchool = useMemo(
    () =>
      initialSchools.find((s) => s.id === selectedSchoolId) ??
      initialSchools[0] ??
      null,
    [initialSchools, selectedSchoolId]
  );

  const [draftStatus, setDraftStatus] = useState<SubscriptionStatus>(
    selectedSchool?.subscriptionStatus ?? "trial"
  );
  const [draftMaxStudents, setDraftMaxStudents] = useState<string>(
    String(selectedSchool?.maxStudents ?? 500)
  );
  const [draftFlags, setDraftFlags] = useState<FeatureFlags>(
    selectedSchool?.featureFlags ?? {
      whatsapp_notification: false,
      online_payment_gateway: false,
      tahfidz_module: false,
      ppdb_online: false,
    }
  );
  const [saveFeedback, setSaveFeedback] = useState<SuperAdminActionResult | null>(
    null
  );
  const [isSaving, startSaving] = useTransition();

  // State modal tambah sekolah
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newSchoolName, setNewSchoolName] = useState("");
  const [newSchoolSlug, setNewSchoolSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [createState, createFormAction, isCreating] = useActionState(
    async (prevState: SuperAdminActionResult, formData: FormData) => {
      const result = await createSchoolAction(prevState, formData);
      if (result.ok) {
        setIsCreateOpen(false);
        setNewSchoolName("");
        setNewSchoolSlug("");
        setSlugTouched(false);
        setSaveFeedback({ ok: true, message: result.message });
        router.refresh();
      }
      return result;
    },
    initialCreateState
  );

  function selectSchool(school: SuperAdminSchoolItem) {
    setSelectedSchoolId(school.id);
    setDraftStatus(school.subscriptionStatus);
    setDraftMaxStudents(String(school.maxStudents));
    setDraftFlags(school.featureFlags);
    setSaveFeedback(null);
  }

  // Tutup modal dengan tombol Escape (R-32)
  useEffect(() => {
    if (!isCreateOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsCreateOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCreateOpen]);

  const filteredSchools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialSchools.filter((s) => {
      if (statusFilter !== "all" && s.subscriptionStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q)
      );
    });
  }, [initialSchools, statusFilter, searchQuery]);

  const summaryMetrics = useMemo(() => {
    const counts = { active: 0, trial: 0, suspended: 0, expired: 0 };
    let totalStudents = 0;
    let totalQuota = 0;
    let waEnabled = 0;
    let paymentEnabled = 0;

    for (const s of initialSchools) {
      counts[s.subscriptionStatus] += 1;
      totalStudents += s.studentCount;
      totalQuota += s.maxStudents;
      if (s.featureFlags.whatsapp_notification) waEnabled += 1;
      if (s.featureFlags.online_payment_gateway) paymentEnabled += 1;
    }

    const usagePct =
      totalQuota > 0
        ? ((totalStudents / totalQuota) * 100).toFixed(1).replace(".", ",")
        : "0";

    return {
      counts,
      totalStudents,
      totalQuota,
      usagePct,
      waEnabled,
      paymentEnabled,
    };
  }, [initialSchools]);

  const selectedSchoolLogs = useMemo(() => {
    if (!selectedSchool) return initialAuditLogs.slice(0, 3);
    const matching = initialAuditLogs.filter(
      (log) => log.schoolId === selectedSchool.id
    );
    return (matching.length > 0 ? matching : initialAuditLogs).slice(0, 3);
  }, [initialAuditLogs, selectedSchool]);

  function handleSaveSettings() {
    if (!selectedSchool) return;
    setSaveFeedback(null);

    startSaving(async () => {
      const result = await updateSchoolSettingsAction({
        schoolId: selectedSchool.id,
        subscriptionStatus: draftStatus,
        maxStudents: Number(draftMaxStudents),
        featureFlags: draftFlags,
      });
      setSaveFeedback(result);
      if (result.ok) {
        router.refresh();
      }
    });
  }

  function handleToggleFlag(key: FeatureFlagName) {
    setDraftFlags((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="flex min-h-screen bg-canvas text-text-primary">
      {/* Slim Icon-Only Sidebar (Desktop 72px, sesuai 07 - Super Admin) */}
      <aside className="hidden w-[72px] shrink-0 flex-col items-center justify-between border-r border-default bg-surface py-5 md:flex">
        <div className="flex flex-col items-center gap-6">
          <div
            title="[LOGO SEKOLAH] • Platform SaaS Sekolah"
            className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-brand-primary text-surface"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 8 L12 3 L20 8 L20 18 L4 18 Z" />
              <path d="M9 18 L9 12 L15 12 L15 18" />
            </svg>
          </div>

          <nav aria-label="Navigasi Super Admin" className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("schools")}
              title="Daftar Sekolah (Tenant)"
              aria-label="Daftar Sekolah (Tenant)"
              aria-current={activeTab === "schools" ? "page" : undefined}
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                activeTab === "schools"
                  ? "bg-soft text-brand-primary"
                  : "text-secondary hover:bg-subtle hover:text-text-primary"
              )}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 20 L21 20" />
                <path d="M5 20 L5 8 L12 4 L19 8 L19 20" />
                <path d="M9 20 L9 13 L15 13 L15 20" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("subscriptions")}
              title="Langganan & Kuota"
              aria-label="Langganan & Kuota"
              aria-current={activeTab === "subscriptions" ? "page" : undefined}
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                activeTab === "subscriptions"
                  ? "bg-soft text-brand-primary"
                  : "text-secondary hover:bg-subtle hover:text-text-primary"
              )}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="4" y="6" width="16" height="12" rx="2" />
                <path d="M4 10 L20 10" />
                <path d="M8 14 L12 14" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              title="Log Audit Admin"
              aria-label="Log Audit Admin"
              aria-current={activeTab === "audit" ? "page" : undefined}
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                activeTab === "audit"
                  ? "bg-soft text-brand-primary"
                  : "text-secondary hover:bg-subtle hover:text-text-primary"
              )}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="6" y="3" width="12" height="18" rx="1" />
                <path d="M9 8 L15 8" />
                <path d="M9 12 L15 12" />
                <path d="M9 16 L13 16" />
              </svg>
            </button>
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <div
            title={`Super Admin: ${adminEmail}`}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-default bg-soft text-sm font-semibold text-brand-primary"
          >
            SA
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              title="Keluar dari akun"
              aria-label="Keluar dari akun"
              className="flex h-11 w-11 items-center justify-center rounded-[8px] text-secondary transition-colors hover:bg-dangerbg hover:text-dangertext focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 21 L5 21 C4 21 3 20 3 19 L3 5 C3 4 4 3 5 3 L9 3" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          </form>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:p-5">
        {sandboxMode ? <SandboxBanner compact={false} className="hidden md:flex" /> : null}
        {sandboxMode ? <SandboxBanner compact={true} className="flex md:hidden" /> : null}

        {/* Topbar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold text-text-primary">
              Manajemen Sekolah & Feature Flags
            </h1>
            <p className="text-xs text-secondary">
              [LOGO SEKOLAH] • Super Admin ({adminEmail}) • Akses Lintas Tenant &
              Log Audit Aktif
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {sandboxMode ? (
              <Badge variant="sandbox">MODE SANDBOX • DATA DEMO</Badge>
            ) : null}
            <Button
              type="button"
              size="touch"
              onClick={() => setIsCreateOpen(true)}
            >
              Tambah Sekolah + Admin TU
            </Button>
            <form action={logoutAction} className="md:hidden">
              <Button type="submit" variant="outline" size="touch">
                Keluar
              </Button>
            </form>
          </div>
        </header>

        {/* Mobile Nav Switcher */}
        <div className="flex gap-2 overflow-x-auto md:hidden">
          {(
            [
              { id: "schools", label: "Daftar Sekolah" },
              { id: "subscriptions", label: "Langganan & Kuota" },
              { id: "audit", label: "Log Audit" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "min-h-[44px] shrink-0 rounded-[8px] border border-default px-3 text-xs font-semibold",
                activeTab === tab.id
                  ? "bg-soft text-brand-primary"
                  : "bg-surface text-secondary"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* KPI Summary Strip */}
        <section className="grid gap-4 md:grid-cols-3">
          <div className="flex flex-col gap-1 rounded-[16px] border border-default bg-surface p-4 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
            <span className="text-xs font-semibold text-secondary">
              TOTAL SEKOLAH (TENANT)
            </span>
            <span className="text-xl font-semibold text-text-primary tabular-nums">
              {initialSchools.length} Sekolah
            </span>
            <span className="text-xs text-secondary tabular-nums">
              {summaryMetrics.counts.active} Aktif • {summaryMetrics.counts.trial}{" "}
              Trial • {summaryMetrics.counts.suspended} Ditangguhkan •{" "}
              {summaryMetrics.counts.expired} Kedaluwarsa
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-[16px] border border-default bg-surface p-4 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
            <span className="text-xs font-semibold text-secondary">
              TOTAL KUOTA SISWA LINTAS TENANT
            </span>
            <span className="text-xl font-semibold text-text-primary tabular-nums">
              {summaryMetrics.totalStudents} / {summaryMetrics.totalQuota} Siswa
            </span>
            <span className="text-xs text-secondary tabular-nums">
              {summaryMetrics.usagePct}% kapasitas terpakai di seluruh tenant
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-[16px] border border-default bg-surface p-4 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
            <span className="text-xs font-semibold text-secondary">
              INTEGRASI SANDBOX AKTIF
            </span>
            <span className="text-xl font-semibold text-brand-primary tabular-nums">
              WA ({summaryMetrics.waEnabled}) • Payment (
              {summaryMetrics.paymentEnabled})
            </span>
            <span className="text-xs text-secondary">
              Mode sandbox Rp 0 • Semua perubahan dicatat di audit_logs
            </span>
          </div>
        </section>

        {activeTab === "audit" ? (
          /* Full Audit Log View */
          <section className="animate-fade-slide-up flex flex-col overflow-hidden rounded-[16px] border border-default bg-surface shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between border-b border-default bg-subtle px-4 py-3">
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Riwayat Audit Super Admin (audit_logs)
                </h2>
                <p className="text-xs text-secondary">
                  Mencatat pembuatan tenant, perubahan status langganan, kuota,
                  dan feature flags
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveTab("schools")}
              >
                Kembali ke Daftar Sekolah
              </Button>
            </div>

            {initialAuditLogs.length === 0 ? (
              <div className="flex flex-col items-center gap-2 p-8 text-center">
                <p className="text-sm font-semibold text-text-primary">
                  Belum ada catatan audit
                </p>
                <p className="text-xs text-secondary">
                  Setiap aksi tulis Super Admin akan muncul di daftar ini.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-default bg-subtle text-xs font-semibold text-secondary">
                      <th className="px-4 py-3">WAKTU (WIB)</th>
                      <th className="px-4 py-3">AKTOR</th>
                      <th className="px-4 py-3">SEKOLAH (TENANT)</th>
                      <th className="px-4 py-3">AKSI</th>
                      <th className="px-4 py-3">RINGKASAN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {initialAuditLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="border-b border-default last:border-b-0"
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-secondary tabular-nums">
                          {formatAuditTime(log.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-text-primary">
                          {log.actorEmail}
                        </td>
                        <td className="px-4 py-3 text-xs text-text-primary">
                          {log.schoolName ?? "Platform"}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="info">{log.action}</Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-secondary">
                          {log.schoolSlug ? `slug: ${log.schoolSlug}` : log.entityId}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : (
          /* Split Workspace: Tabel Tenant + Panel Pengaturan Tenant & Feature Flags */
          <section className="flex flex-1 flex-col gap-4 xl:flex-row">
            {/* Left Table Column */}
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-default bg-surface p-3">
                <label className="sr-only" htmlFor="filter-status">
                  Filter status langganan
                </label>
                <select
                  id="filter-status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "all" | SubscriptionStatus)
                  }
                  className="h-11 rounded-[8px] border border-default bg-subtle px-3 text-xs font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  <option value="all">Status: Semua Langganan</option>
                  <option value="active">Aktif</option>
                  <option value="trial">Trial</option>
                  <option value="suspended">Ditangguhkan</option>
                  <option value="expired">Kedaluwarsa</option>
                </select>

                <label className="sr-only" htmlFor="search-tenant">
                  Cari nama sekolah atau slug tenant
                </label>
                <Input
                  id="search-tenant"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama sekolah atau slug tenant"
                  className="min-w-[200px] flex-1"
                />
              </div>

              {/* Tenant DataTable */}
              <div className="flex flex-1 flex-col justify-between overflow-hidden rounded-[16px] border border-default bg-surface shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
                {filteredSchools.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
                    <p className="text-base font-semibold text-text-primary">
                      Belum ada sekolah yang sesuai filter
                    </p>
                    <p className="text-sm text-secondary">
                      Ubah kata kunci pencarian atau setel ulang filter status
                      langganan.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="touch"
                      onClick={() => {
                        setStatusFilter("all");
                        setSearchQuery("");
                      }}
                    >
                      Reset Filter
                    </Button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-default bg-subtle text-xs font-semibold text-secondary">
                          <th className="px-4 py-3">SEKOLAH / SLUG</th>
                          <th className="px-4 py-3">KUOTA SISWA</th>
                          <th className="px-4 py-3">LANGGANAN</th>
                          <th className="px-4 py-3">FITUR AKTIF</th>
                          <th className="px-4 py-3">AKSI</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredSchools.map((school) => {
                          const isSelected = selectedSchool?.id === school.id;
                          const statusMeta =
                            STATUS_META[school.subscriptionStatus];
                          const flagSummary = formatActiveFlagsSummary(school);
                          const actionLabel =
                            school.subscriptionStatus === "suspended"
                              ? "Aktifkan"
                              : school.subscriptionStatus === "expired"
                                ? "Perpanjang"
                                : "Kelola Flag";

                          return (
                            <tr
                              key={school.id}
                              className={cn(
                                "border-b border-default transition-colors",
                                isSelected ? "bg-soft" : "bg-surface hover:bg-subtle/60"
                              )}
                            >
                              <td className="px-4 py-3">
                                <div className="flex flex-col gap-1">
                                  <span className="font-semibold text-text-primary">
                                    {school.name}
                                  </span>
                                  <span className="text-xs text-secondary">
                                    slug: {school.slug}
                                  </span>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 font-semibold text-text-primary tabular-nums">
                                {school.studentCount} / {school.maxStudents}
                              </td>
                              <td className="px-4 py-3">
                                <Badge variant={statusMeta.badgeVariant}>
                                  {statusMeta.label}
                                </Badge>
                              </td>
                              <td
                                className={cn(
                                  "px-4 py-3 text-xs font-semibold",
                                  flagSummary.tone === "primary"
                                    ? "text-brand-primary"
                                    : flagSummary.tone === "danger"
                                      ? "text-dangertext"
                                      : flagSummary.tone === "muted"
                                        ? "text-secondary"
                                        : "text-text-primary"
                                )}
                              >
                                {flagSummary.text}
                              </td>
                              <td className="px-4 py-3">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={isSelected ? "default" : "outline"}
                                  onClick={() => selectSchool(school)}
                                >
                                  {actionLabel}
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-default bg-subtle px-4 py-3 text-xs">
                  <span className="text-secondary">
                    Menampilkan {filteredSchools.length} dari{" "}
                    {initialSchools.length} sekolah terdaftar • Isolasi
                    school_id aktif
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("audit")}
                    className="font-semibold text-brand-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    Semua aksi tulis dicatat ke audit_logs
                  </button>
                </div>
              </div>
            </div>

            {/* Right Panel: Pengaturan Tenant & Feature Flags */}
            <aside className="flex w-full shrink-0 flex-col gap-4 rounded-[16px] border border-default bg-surface p-5 shadow-[0_4px_16px_rgba(15,23,42,0.08)] xl:w-[420px]">
              {!selectedSchool ? (
                <div className="flex flex-col gap-2 py-8 text-center">
                  <p className="text-sm font-semibold text-text-primary">
                    Pilih sekolah di sebelah kiri
                  </p>
                  <p className="text-xs text-secondary">
                    Atur status langganan, kuota siswa, dan feature flags
                    tenant.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-1">
                    <h2 className="text-base font-semibold text-text-primary">
                      Pengaturan Tenant & Feature Flags
                    </h2>
                    <p className="text-xs text-secondary">
                      {selectedSchool.name} • slug: {selectedSchool.slug}
                    </p>
                  </div>

                  {/* Status Langganan & Kuota */}
                  <div className="flex flex-col gap-3 rounded-[12px] border border-default bg-subtle p-3">
                    <span className="text-xs font-semibold text-secondary tabular-nums">
                      STATUS LANGGANAN & KUOTA ({selectedSchool.studentCount} /{" "}
                      {draftMaxStudents || selectedSchool.maxStudents})
                    </span>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { value: "trial", label: "Trial" },
                          { value: "active", label: "Aktif" },
                          { value: "suspended", label: "Tangguhkan" },
                          { value: "expired", label: "Kedaluwarsa" },
                        ] as const
                      ).map((opt) => {
                        const isActiveOpt = draftStatus === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setDraftStatus(opt.value)}
                            aria-pressed={isActiveOpt}
                            className={cn(
                              "min-h-[40px] rounded-[8px] border border-default px-2 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                              isActiveOpt && opt.value === "active"
                                ? "bg-successbg text-successtext"
                                : isActiveOpt && opt.value === "suspended"
                                  ? "bg-dangerbg text-dangertext"
                                  : isActiveOpt && opt.value === "trial"
                                    ? "bg-warningbg text-warningtext"
                                    : isActiveOpt
                                      ? "bg-soft text-brand-primary"
                                      : "bg-surface text-secondary hover:text-text-primary"
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="max-students-input"
                        className="text-xs font-semibold text-text-primary"
                      >
                        Batas Kuota Siswa
                      </label>
                      <Input
                        id="max-students-input"
                        type="number"
                        min={1}
                        max={100000}
                        value={draftMaxStudents}
                        onChange={(e) => setDraftMaxStudents(e.target.value)}
                        className="h-10 w-28 text-right tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Saklar Feature Flags */}
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold text-secondary">
                      SAKLAR FEATURE FLAGS (JSONB SERVER)
                    </span>

                    {FLAG_ITEMS.map((item) => {
                      const checked = Boolean(draftFlags[item.key]);
                      return (
                        <div
                          key={item.key}
                          className={cn(
                            "flex items-center justify-between gap-3 rounded-[12px] border border-default p-3",
                            item.isPlaceholder ? "bg-surface" : "bg-subtle"
                          )}
                        >
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={cn(
                                "text-xs font-semibold",
                                item.isPlaceholder && !checked
                                  ? "text-secondary"
                                  : "text-text-primary"
                              )}
                            >
                              {item.title}
                            </span>
                            <span className="text-xs text-secondary">
                              {item.description}
                            </span>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            aria-label={item.title}
                            onClick={() => handleToggleFlag(item.key)}
                            className={cn(
                              "flex h-6 w-11 shrink-0 items-center rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                              checked
                                ? "justify-end bg-brand-primary"
                                : "justify-start bg-default"
                            )}
                          >
                            <span className="h-4 w-4 rounded-full bg-surface shadow-sm" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Riwayat Audit Terbaru */}
                  <div className="flex flex-col gap-1.5 rounded-[12px] border border-default bg-subtle p-3">
                    <span className="text-xs font-semibold text-secondary">
                      RIWAYAT AUDIT TERBARU (audit_logs)
                    </span>
                    {selectedSchoolLogs.length === 0 ? (
                      <span className="text-xs text-secondary">
                        Belum ada aktivitas audit tercatat.
                      </span>
                    ) : (
                      selectedSchoolLogs.map((log) => (
                        <p key={log.id} className="text-xs text-text-primary">
                          <span className="font-semibold tabular-nums">
                            {formatAuditTime(log.createdAt)} WIB
                          </span>{" "}
                          • {log.action} ({log.schoolSlug ?? "platform"})
                        </p>
                      ))
                    )}
                  </div>

                  {saveFeedback ? (
                    <div
                      role={saveFeedback.ok ? "status" : "alert"}
                      className={cn(
                        "rounded-[8px] border border-default px-3 py-2 text-xs font-semibold",
                        saveFeedback.ok
                          ? "bg-successbg text-successtext"
                          : "bg-dangerbg text-dangertext"
                      )}
                    >
                      {saveFeedback.message}
                    </div>
                  ) : null}

                  <Button
                    type="button"
                    size="touch"
                    disabled={isSaving}
                    onClick={handleSaveSettings}
                    className="mt-auto w-full"
                  >
                    {isSaving
                      ? "Menyimpan Perubahan..."
                      : "Simpan Perubahan & Catat Audit"}
                  </Button>
                </>
              )}
            </aside>
          </section>
        )}
      </div>

      {/* Modal Tambah Sekolah + Admin TU Pertama */}
      {isCreateOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-school-title"
          className="animate-backdrop-fade fixed inset-0 z-50 flex items-center justify-center bg-text-primary/40 p-4"
        >
          <div className="animate-modal-pop w-full max-w-lg rounded-[16px] border border-default bg-surface p-6 shadow-[0_4px_16px_rgba(15,23,42,0.16)]">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2
                  id="create-school-title"
                  className="text-base font-semibold text-text-primary"
                >
                  Tambah Sekolah Baru & Admin TU
                </h2>
                <p className="text-xs text-secondary">
                  Membuat tenant sekolah, akun Admin TU pertama di Supabase Auth,
                  dan catatan audit secara atomik
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCreateOpen(false)}
              >
                Tutup
              </Button>
            </div>

            <form action={createFormAction} className="flex flex-col gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new-name"
                    className="text-xs font-semibold text-text-primary"
                  >
                    Nama Sekolah
                  </label>
                  <Input
                    id="new-name"
                    name="name"
                    required
                    value={newSchoolName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setNewSchoolName(v);
                      if (!slugTouched) {
                        setNewSchoolSlug(slugifySchoolName(v));
                      }
                    }}
                    placeholder="Contoh: SMA Bina Bangsa"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new-slug"
                    className="text-xs font-semibold text-text-primary"
                  >
                    Slug Tenant
                  </label>
                  <Input
                    id="new-slug"
                    name="slug"
                    required
                    value={newSchoolSlug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setNewSchoolSlug(e.target.value.toLowerCase());
                    }}
                    placeholder="sma-bina-bangsa"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new-sub"
                    className="text-xs font-semibold text-text-primary"
                  >
                    Status Langganan Awal
                  </label>
                  <select
                    id="new-sub"
                    name="subscriptionStatus"
                    defaultValue="trial"
                    className="h-11 rounded-[8px] border border-default bg-surface px-3 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    <option value="trial">Trial</option>
                    <option value="active">Aktif</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new-quota"
                    className="text-xs font-semibold text-text-primary"
                  >
                    Kuota Siswa Maksimal
                  </label>
                  <Input
                    id="new-quota"
                    name="maxStudents"
                    type="number"
                    min={1}
                    max={100000}
                    defaultValue={500}
                    required
                    className="tabular-nums"
                  />
                </div>
              </div>

              <div className="h-px bg-default" />

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="new-admin-name"
                  className="text-xs font-semibold text-text-primary"
                >
                  Nama Admin TU Pertama
                </label>
                <Input
                  id="new-admin-name"
                  name="adminName"
                  required
                  placeholder="Nama lengkap staf Tata Usaha"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new-admin-email"
                    className="text-xs font-semibold text-text-primary"
                  >
                    Email Admin TU
                  </label>
                  <Input
                    id="new-admin-email"
                    name="adminEmail"
                    type="email"
                    required
                    placeholder="tu@sekolah-baru.id"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new-admin-pass"
                    className="text-xs font-semibold text-text-primary"
                  >
                    Kata Sandi Awal (Min. 8)
                  </label>
                  <Input
                    id="new-admin-pass"
                    name="adminPassword"
                    type="password"
                    minLength={8}
                    required
                    placeholder="Minimal 8 karakter"
                  />
                </div>
              </div>

              {createState.message && !createState.ok ? (
                <div
                  role="alert"
                  className="rounded-[8px] border border-default bg-dangerbg px-3 py-2 text-xs font-semibold text-dangertext"
                >
                  {createState.message}
                </div>
              ) : null}

              <div className="mt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="touch"
                  onClick={() => setIsCreateOpen(false)}
                >
                  Batal
                </Button>
                <Button type="submit" size="touch" disabled={isCreating}>
                  {isCreating
                    ? "Membuat Sekolah & Akun..."
                    : "Simpan Sekolah & Admin TU"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
