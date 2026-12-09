import { Skeleton } from "@/components/ui/skeleton";

export default function GlobalLoadingPage() {
  return (
    <main
      aria-busy="true"
      aria-label="Memuat halaman"
      className="mx-auto flex min-h-screen max-w-5xl flex-col gap-5 bg-canvas px-4 py-8 md:px-8"
    >
      <div className="flex items-center justify-between rounded-[16px] border border-default bg-surface p-5">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-secondary">
            Memuat ringkasan dan data sekolah...
          </p>
          <Skeleton className="h-6 w-56" />
        </div>
        <Skeleton className="h-11 w-28" />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-28 rounded-[16px]" />
        <Skeleton className="h-28 rounded-[16px]" />
        <Skeleton className="h-28 rounded-[16px]" />
      </div>

      <Skeleton className="h-72 rounded-[16px]" />
    </main>
  );
}
