import { logoutAction } from "@/app/(auth)/actions";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type TenantContext } from "@/lib/auth";
import { isSandboxIntegrationActive } from "@/lib/env";

interface RoleShellProps {
  ctx: TenantContext;
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}

const ROLE_LABELS: Record<TenantContext["role"], string> = {
  super_admin: "Super Admin (Lintas Sekolah)",
  school_admin: "Staf Tata Usaha",
  treasurer: "Bendahara Sekolah",
  teacher: "Guru Wali Kelas",
};

export function RoleShell({ ctx, title, subtitle, children }: RoleShellProps) {
  const sandbox = isSandboxIntegrationActive();

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-5 px-4 py-6 md:px-8">
      {sandbox ? <SandboxBanner /> : null}

      <header className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-default bg-surface p-5 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-text-primary">{title}</h1>
            <Badge variant="info">{ROLE_LABELS[ctx.role]}</Badge>
          </div>
          <p className="text-xs text-secondary">{subtitle}</p>
        </div>

        <form action={logoutAction}>
          <Button type="submit" variant="outline" size="touch">
            Keluar
          </Button>
        </form>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Konteks Sesi & Isolasi Tenant Terverifikasi</CardTitle>
          <CardDescription>
            Data di bawah diambil dari verifikasi server Supabase Auth dan
            profil database
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm md:grid-cols-2">
          <div className="flex flex-col gap-1 rounded-[12px] border border-default bg-subtle p-3">
            <span className="text-xs font-semibold text-secondary">
              PENGGUNA AKTIF
            </span>
            <span className="font-semibold text-text-primary">{ctx.name}</span>
            <span className="text-xs text-secondary">{ctx.email}</span>
          </div>
          <div className="flex flex-col gap-1 rounded-[12px] border border-default bg-subtle p-3 tabular-nums">
            <span className="text-xs font-semibold text-secondary">
              TENANT (SCHOOL_ID)
            </span>
            <span className="font-semibold text-text-primary">
              {ctx.schoolName ?? "Lintas Sekolah (Super Admin)"}
            </span>
            <span className="text-xs text-secondary">
              {ctx.schoolId
                ? `${ctx.schoolId} • Status: ${ctx.subscriptionStatus}`
                : "school_id = NULL"}
            </span>
          </div>
        </CardContent>
      </Card>

      {children}
    </main>
  );
}
