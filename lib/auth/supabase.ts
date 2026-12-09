import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { requireSupabaseAdminEnv, requireSupabasePublicEnv } from "@/lib/env";

/**
 * Klien Supabase untuk Server Components, Server Actions, dan Route Handlers.
 * Memakai Next.js 16 async `cookies()` serta mendukung `sb_publishable_...` maupun JWT.
 */
export async function createSupabaseServerClient() {
  const { url, anonKey } = requireSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Aman diabaikan saat dipanggil dari Server Component read-only.
        }
      },
    },
  });
}

/**
 * Klien Supabase Admin (service role / `sb_secret_...`) khusus operasi server seperti seed & onboarding sekolah.
 */
export function createSupabaseAdminClient() {
  const { url, serviceRoleKey } = requireSupabaseAdminEnv();

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
