"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center bg-canvas px-4 py-10">
      <Card className="w-full p-2">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-[12px] bg-dangerbg text-dangertext">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <CardTitle className="text-[20px] text-dangertext">
            Terjadi Gangguan Memuat Halaman
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          <p className="text-sm text-secondary">
            Sistem mengalami kendala sementara saat memproses permintaan Anda. Silakan muat ulang halaman atau kembali ke beranda.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" size="touch" onClick={() => reset()}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Muat Ulang Data
            </Button>
            <Link
              href="/"
              className={cn(buttonVariants({ variant: "outline", size: "touch" }))}
            >
              Ke Beranda
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
