import Link from "next/link";
import { redirect } from "next/navigation";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  getDefaultHomeRoute,
  getTenantContext,
  SubscriptionBlockedError,
} from "@/lib/auth";
import { isSandboxIntegrationActive } from "@/lib/env";
import { cn } from "@/lib/utils";

export default async function HomePage() {
  try {
    const ctx = await getTenantContext();
    redirect(getDefaultHomeRoute(ctx.role));
  } catch (err) {
    if (err instanceof SubscriptionBlockedError) {
      redirect(`/langganan-terblokir?status=${err.subscriptionStatus}`);
    }
    // Belum login: tampilkan halaman pengantar singkat menuju /login.
  }

  const sandbox = isSandboxIntegrationActive();

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-6 px-4 py-8 md:px-8">
      {sandbox ? <SandboxBanner /> : null}

      <Card className="p-2 md:p-4">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-xl">
              SaaS Manajemen Sekolah Multi-Tenant
            </CardTitle>
            <Badge variant="sandbox">MODE SANDBOX • DATA DEMO</Badge>
          </div>
          <CardDescription>
            Platform terpadu untuk Super Admin, Staf Tata Usaha, Bendahara, dan
            Guru Wali Kelas dengan isolasi tenant ketat.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 text-sm md:grid-cols-2">
            <div className="rounded-[12px] border border-default bg-subtle p-4">
              <p className="text-xs font-semibold text-secondary">
                KEUANGAN & SPP SANDBOX
              </p>
              <p className="mt-1 font-semibold text-text-primary tabular-nums">
                Format Rupiah (id-ID) • Zona Waktu Asia/Jakarta
              </p>
            </div>
            <div className="rounded-[12px] border border-default bg-subtle p-4">
              <p className="text-xs font-semibold text-secondary">
                ISOLASI MULTI-TENANT
              </p>
              <p className="mt-1 font-semibold text-text-primary">
                Supabase Auth + Prisma Tenant Extension + RLS Deny-All
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "default", size: "touch" }))}
            >
              Masuk ke Sistem Sekolah
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
