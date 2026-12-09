import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center bg-canvas px-4 py-10">
      <Card className="w-full p-2">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-[12px] border border-default bg-subtle text-secondary">
            <FileQuestion className="h-6 w-6" aria-hidden="true" />
          </div>
          <CardTitle className="text-[20px]">Halaman Tidak Ditemukan</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          <p className="text-sm text-secondary">
            Alamat halaman yang Anda buka tidak tersedia atau sudah dipindahkan.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link
              href="/"
              className={cn(buttonVariants({ variant: "default", size: "touch" }))}
            >
              Kembali ke Beranda
            </Link>
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "outline", size: "touch" }))}
            >
              Halaman Masuk
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
