"use client";

import { useActionState, useRef, useState } from "react";
import Image from "next/image";
import { BookOpenCheck, Landmark, ShieldCheck, Users } from "lucide-react";
import { loginAction, type LoginActionState } from "@/app/(auth)/actions";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/auth/supabase-browser";
import { cn } from "@/lib/utils";

interface LoginFormProps {
  sandboxMode: boolean;
  initialError?: string | null;
}

const CAMPUS_PHOTO_URL =
  "https://images.unsplash.com/photo-1562774053-701939374585?w=1200&auto=format&fit=crop&q=80";

const DEMO_ROLE_ACCOUNTS = [
  { label: "Super Admin", email: "superadmin@sekolah-demo.id" },
  { label: "Admin TU", email: "tu@smp-harapan.demo.id" },
  { label: "Bendahara", email: "bendahara@smp-harapan.demo.id" },
  { label: "Guru Wali Kelas", email: "guru7a@smp-harapan.demo.id" },
] as const;

const PLATFORM_HIGHLIGHTS = [
  {
    icon: Landmark,
    title: "Keuangan & SPP",
    desc: "Tagihan massal idempoten & kuitansi siap cetak",
  },
  {
    icon: Users,
    title: "Master Data & Excel",
    desc: "Import siswa validasi otomatis & batas kuota",
  },
  {
    icon: BookOpenCheck,
    title: "Absensi, Nilai & WA",
    desc: "Input mobile guru & teruskan ke WA wali murid",
  },
] as const;

const initialState: LoginActionState = { error: null };

export function LoginForm({ sandboxMode, initialError = null }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(
    loginAction,
    initialState
  );
  const [email, setEmail] = useState(
    sandboxMode ? "bendahara@smp-harapan.demo.id" : ""
  );
  const [showPassword, setShowPassword] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const activeError = state.error ?? googleError ?? initialError;

  function handleSelectDemoRole(roleEmail: string) {
    setEmail(roleEmail);
    passwordInputRef.current?.focus();
  }

  async function handleGoogleLogin() {
    setGoogleError(null);
    setIsGoogleLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setGoogleError("Gagal memulai login Google. Silakan coba lagi.");
        setIsGoogleLoading(false);
      }
    } catch {
      setGoogleError("Terjadi kendala saat menghubungi layanan Google.");
      setIsGoogleLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-canvas lg:grid-cols-12">
      {/* Kolom Kiri: Form Login Bersih (Mobile-First & Desktop Split) */}
      <section className="flex flex-col items-center justify-center px-4 py-6 sm:px-8 lg:col-span-5 lg:px-10">
        {sandboxMode ? (
          <div className="mb-4 w-full max-w-[440px]">
            <SandboxBanner compact={false} className="hidden md:flex" />
            <SandboxBanner compact={true} className="flex md:hidden" />
          </div>
        ) : null}

        <Card className="animate-fade-slide-up w-full max-w-[440px] border border-default bg-surface p-5 shadow-[0_4px_16px_rgba(15,23,42,0.08)] md:p-7">
          <div className="flex flex-col gap-5">
            {/* Header Merek Sekolah */}
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-brand-primary text-surface shadow-xs"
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
                >
                  <path d="M4 8 L12 3 L20 8 L20 18 L4 18 Z" />
                  <path d="M9 18 L9 12 L15 12 L15 18" />
                </svg>
              </div>
              <div className="flex flex-col gap-1">
                <h1 className="text-xl font-semibold leading-tight text-text-primary">
                  Masuk ke Sistem Sekolah
                </h1>
                <p className="text-xs text-secondary">
                  Portal Operasional & Keuangan Multi-Tenant
                </p>
              </div>
            </div>

            {sandboxMode ? (
              <div>
                <Badge variant="sandbox">MODE SANDBOX • DATA DEMO</Badge>
              </div>
            ) : null}

            <form action={formAction} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="email"
                  className="text-xs font-semibold text-text-primary"
                >
                  Email Akun Sekolah
                </label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@sekolah.sch.id"
                  className="h-11 rounded-[8px] transition-colors"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="password"
                  className="text-xs font-semibold text-text-primary"
                >
                  Kata Sandi
                </label>
                <div className="relative flex items-center">
                  <Input
                    ref={passwordInputRef}
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    minLength={6}
                    placeholder="Masukkan kata sandi"
                    className="h-11 rounded-[8px] pr-24 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-pressed={showPassword}
                    className="absolute right-2 min-h-[36px] rounded-[8px] px-2.5 py-1.5 text-xs font-semibold text-brand-primary transition-all duration-150 hover:bg-soft active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    {showPassword ? "Sembunyikan" : "Tampilkan"}
                  </button>
                </div>
                <p className="text-xs text-secondary">
                  Sesi diverifikasi di server (Supabase Auth) dengan isolasi{" "}
                  <code className="font-semibold">school_id</code>
                </p>
              </div>

              {activeError ? (
                <div
                  role="alert"
                  className="animate-fade-slide-up rounded-[8px] border border-default bg-dangerbg px-3 py-2.5 text-xs font-semibold text-dangertext"
                >
                  {activeError}
                </div>
              ) : null}

              <Button
                type="submit"
                size="touch"
                disabled={isPending || isGoogleLoading}
                className="w-full"
              >
                {isPending ? "Memverifikasi Sesi..." : "Masuk ke Dashboard"}
              </Button>
            </form>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-default" />
              <span className="text-xs font-medium text-secondary">atau</span>
              <div className="h-px flex-1 bg-default" />
            </div>

            <div className="flex flex-col gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="touch"
                disabled={isPending || isGoogleLoading}
                onClick={handleGoogleLogin}
                className="w-full"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {isGoogleLoading
                    ? "Menghubungkan ke Google..."
                    : "Masuk dengan Google"}
                </span>
              </Button>
              <p className="text-center text-xs text-secondary">
                Khusus akun Google yang sudah didaftarkan oleh Admin TU sekolah.
              </p>
            </div>

            {sandboxMode ? (
              <>
                <div className="h-px w-full bg-default" />

                <div className="flex flex-col gap-2.5 rounded-[12px] border border-default bg-subtle p-3">
                  <p className="text-xs font-semibold text-secondary">
                    AKSES CEPAT PERAN DEMO (MODE SANDBOX)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {DEMO_ROLE_ACCOUNTS.map((item) => {
                      const isSelected =
                        email.trim().toLowerCase() === item.email;
                      return (
                        <button
                          key={item.email}
                          type="button"
                          onClick={() => handleSelectDemoRole(item.email)}
                          className={cn(
                            "min-h-[36px] rounded-[8px] border border-default px-3 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                            isSelected
                              ? "border-brand-primary/30 bg-soft text-brand-primary shadow-xs"
                              : "bg-surface text-text-primary hover:bg-soft/60"
                          )}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-secondary">
                    Pilih peran untuk mengisi email demo, lalu masukkan kata
                    sandi demo. Pengguna diarahkan otomatis sesuai role dan
                    tenant <code className="font-semibold">school_id</code> aktif.
                  </p>
                </div>
              </>
            ) : null}
          </div>
        </Card>
      </section>

      {/* Kolom Kanan (Desktop Only lg+): Foto Kampus Modern Unsplash + Overlay Kontras WCAG AA */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#1E3A8A] via-[#1E40AF] to-[#0F172A] lg:col-span-7 lg:flex">
        {!imageFailed ? (
          <Image
            src={CAMPUS_PHOTO_URL}
            alt="Gedung kampus sekolah modern dengan arsitektur cerah"
            fill
            priority
            sizes="(min-width: 1024px) 58vw, 0vw"
            onError={() => setImageFailed(true)}
            className="object-cover"
          />
        ) : null}

        {/* Overlay scrim untuk menjaga keterbacaan teks putih >= 4.5:1 */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/95 via-[#0F172A]/55 to-[#0F172A]/25"
        />

        <div className="relative z-10 flex h-full w-full flex-col justify-between p-10 xl:p-12">
          <div className="animate-fade-slide-up flex items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-surface/25 bg-[#0F172A]/60 px-4 py-1.5 text-xs font-semibold text-surface backdrop-blur-md">
              <ShieldCheck className="h-4 w-4 text-chart" aria-hidden="true" />
              <span>Isolasi Data Multi-Tenant Ketat per Sekolah</span>
            </div>
          </div>

          <div className="animate-fade-slide-up space-y-6">
            <div className="max-w-xl space-y-3">
              <h2 className="text-[28px] font-semibold leading-tight text-surface">
                Operasional Sekolah Lebih Rapi, Transparan, dan Terhubung dengan Wali Murid
              </h2>
              <p className="text-sm leading-relaxed text-surface/90">
                Satu platform terpadu untuk Tata Usaha, Bendahara, dan Guru Wali Kelas dengan pencatatan keuangan SPP terukur, absensi mobile cepat, dan pelaporan WhatsApp terkendali.
              </p>
            </div>

            <div className="grid gap-3 xl:grid-cols-3">
              {PLATFORM_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-[12px] border border-surface/20 bg-[#0F172A]/65 p-4 backdrop-blur-md transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <Icon
                      className="h-5 w-5 text-chart"
                      aria-hidden="true"
                    />
                    <p className="mt-2.5 text-sm font-semibold text-surface">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-surface/85">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
}
