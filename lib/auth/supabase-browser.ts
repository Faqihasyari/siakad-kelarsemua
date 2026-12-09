"use client";

import { createBrowserClient } from "@supabase/ssr";

/**
 * Klien Supabase browser (Client Components) yang kompatibel dengan `sb_publishable_...` maupun JWT.
 */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY wajib terisi."
    );
  }

  return createBrowserClient(url, anonKey);
}
