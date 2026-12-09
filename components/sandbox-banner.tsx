import { cn } from "@/lib/utils";

interface SandboxBannerProps {
  compact?: boolean;
  className?: string;
}

/** Penanda wajib mode sandbox/mock agar data demo tidak disalahartikan sebagai transaksi produksi. */
export function SandboxBanner({ compact = false, className }: SandboxBannerProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-3 rounded-[8px] border border-default bg-warningbg text-warningtext",
        compact ? "px-3 py-2 text-xs" : "px-4 py-2 text-xs",
        className
      )}
    >
      <span className="inline-flex shrink-0 items-center rounded-full bg-warningtext px-2 py-0.5 text-xs font-semibold text-surface">
        SANDBOX
      </span>
      <span className="font-semibold">
        {compact
          ? "WA & Payment Mode Simulasi (Data Demo)"
          : "MODE SANDBOX • DATA DEMO: Payment Gateway dan WhatsApp Gateway berjalan dalam mode simulasi (Rp 0)"}
      </span>
    </div>
  );
}
