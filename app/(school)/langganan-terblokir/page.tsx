import { logoutAction } from "@/app/(auth)/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface LanggananTerblokirPageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function LanggananTerblokirPage({
  searchParams,
}: LanggananTerblokirPageProps) {
  const { status } = await searchParams;
  const labelStatus =
    status === "expired" ? "Kedaluwarsa (Expired)" : "Ditangguhkan (Suspended)";

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-8">
      <Card className="p-2">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Akses Sekolah Ditangguhkan</CardTitle>
            <Badge variant="danger">{labelStatus}</Badge>
          </div>
          <CardDescription>
            Status langganan sekolah Anda saat ini tidak mengizinkan akses
            operasional.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-text-primary">
            Silakan hubungi pengelola platform (Super Admin) atau pihak yayasan
            untuk memperbarui status langganan sekolah Anda.
          </p>
          <form action={logoutAction}>
            <Button type="submit" variant="outline" size="touch" className="w-full">
              Keluar dari Akun
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
