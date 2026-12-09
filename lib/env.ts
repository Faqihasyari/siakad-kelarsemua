import { z } from "zod";

/**
 * Validasi dan pembacaan environment terpusat (`CLAUDE.md` bagian 3.6 & 5).
 *
 * Prinsip fail-safe:
 * - Jika `PAYMENT_GATEWAY_MODE` atau `WA_GATEWAY_MODE` tidak disetel / tidak valid di non-production,
 *   sistem jatuh aman ke `"sandbox"` dan provider `"mock"`.
 * - Mode `"production"` hanya sah jika `NODE_ENV === "production"`, `APP_ENV === "production"`,
 *   provider bukan `"mock"`, dan kredensial production terisi lengkap.
 * - Mendukung format key Supabase terbaru (`sb_publishable_...`, `sb_secret_...`) maupun JWT (`eyJ...`).
 */
const optionalString = z.string().trim().optional().default("");

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().trim().url().catch("http://localhost:3000"),

  NEXT_PUBLIC_SUPABASE_URL: optionalString,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  DATABASE_URL: optionalString,
  DIRECT_URL: optionalString,

  PAYMENT_GATEWAY_MODE: z.enum(["sandbox", "production"]).catch("sandbox"),
  PAYMENT_PROVIDER: z.enum(["mock", "midtrans", "xendit", "mayar"]).catch("mock"),
  PAYMENT_SANDBOX_API_KEY: optionalString,
  PAYMENT_SANDBOX_WEBHOOK_SECRET: optionalString,
  PAYMENT_PROD_API_KEY: optionalString,
  PAYMENT_PROD_WEBHOOK_SECRET: optionalString,

  WA_GATEWAY_MODE: z.enum(["sandbox", "production"]).catch("sandbox"),
  WA_PROVIDER: z.enum(["mock", "fonnte", "wablas"]).catch("mock"),
  WA_SANDBOX_API_TOKEN: optionalString,
  WA_PROD_API_TOKEN: optionalString,
  WA_SEND_DELAY_MS: z.coerce.number().int().min(0).max(30000).catch(1500),
});

export type AppEnv = z.infer<typeof rawEnvSchema>;

/** Memvalidasi kombinasi mode integration terhadap NODE_ENV, APP_ENV, dan kredensial. */
export function parseEnv(input: Record<string, string | undefined>): AppEnv {
  const parsed = rawEnvSchema.parse(input);
  const isProdRuntime = parsed.NODE_ENV === "production" && parsed.APP_ENV === "production";

  if (parsed.PAYMENT_GATEWAY_MODE === "production") {
    if (!isProdRuntime) {
      throw new Error(
        "PAYMENT_GATEWAY_MODE=production ditolak di luar NODE_ENV=production dan APP_ENV=production."
      );
    }
    if (
      parsed.PAYMENT_PROVIDER === "mock" ||
      !parsed.PAYMENT_PROD_API_KEY ||
      !parsed.PAYMENT_PROD_WEBHOOK_SECRET
    ) {
      throw new Error(
        "PAYMENT_GATEWAY_MODE=production mewajibkan PAYMENT_PROVIDER non-mock serta PAYMENT_PROD_API_KEY dan PAYMENT_PROD_WEBHOOK_SECRET."
      );
    }
  }

  if (parsed.WA_GATEWAY_MODE === "production") {
    if (!isProdRuntime) {
      throw new Error(
        "WA_GATEWAY_MODE=production ditolak di luar NODE_ENV=production dan APP_ENV=production."
      );
    }
    if (parsed.WA_PROVIDER === "mock" || !parsed.WA_PROD_API_TOKEN) {
      throw new Error(
        "WA_GATEWAY_MODE=production mewajibkan WA_PROVIDER non-mock dan WA_PROD_API_TOKEN."
      );
    }
  }

  return parsed;
}

export const env: AppEnv = parseEnv(process.env);

export function isSandboxIntegrationActive(): boolean {
  return (
    env.PAYMENT_GATEWAY_MODE === "sandbox" ||
    env.PAYMENT_PROVIDER === "mock" ||
    env.WA_GATEWAY_MODE === "sandbox" ||
    env.WA_PROVIDER === "mock"
  );
}

const supabaseKeySchema = z.string().trim().min(10, "Kunci Supabase tidak boleh kosong.");
const supabaseUrlSchema = z.string().trim().url("NEXT_PUBLIC_SUPABASE_URL harus berupa URL valid.");

/**
 * Mengambil konfigurasi publik Supabase (kompatibel dengan `sb_publishable_...` maupun JWT `eyJ...`).
 */
export function requireSupabasePublicEnv(): { url: string; anonKey: string } {
  const url = supabaseUrlSchema.parse(env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = supabaseKeySchema.parse(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return { url, anonKey };
}

/**
 * Mengambil konfigurasi server admin Supabase (kompatibel dengan `sb_secret_...` maupun JWT `eyJ...`).
 * Hanya boleh dipanggil di server.
 */
export function requireSupabaseAdminEnv(): { url: string; serviceRoleKey: string } {
  if (typeof window !== "undefined") {
    throw new Error("requireSupabaseAdminEnv tidak boleh dipanggil di browser.");
  }
  const url = supabaseUrlSchema.parse(env.NEXT_PUBLIC_SUPABASE_URL);
  const serviceRoleKey = supabaseKeySchema.parse(env.SUPABASE_SERVICE_ROLE_KEY);
  return { url, serviceRoleKey };
}
