"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createSupabaseServerClient,
  getDefaultHomeRoute,
} from "@/lib/auth";
import { findUserProfileByAuthId, getSchoolAccessInfo } from "@/lib/db";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Format email tidak valid.")
    .transform((val) => val.toLowerCase()),
  password: z.string().min(6, "Kata sandi minimal 6 karakter."),
});

export interface LoginActionState {
  error: string | null;
}

/**
 * Server Action untuk login multi-tenant lewat Supabase Auth.
 * Menentukan rute tujuan berdasarkan role & school_id terverifikasi dari database server.
 */
export async function loginAction(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return { error: firstIssue ?? "Periksa kembali email dan kata sandi." };
  }

  const supabase = await createSupabaseServerClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (signInError) {
    return { error: "Email atau kata sandi tidak sesuai." };
  }

  // CLAUDE.md 2.1.3: Verifikasi ulang user di server lewat getUser()
  const {
    data: { user },
    error: getUserError,
  } = await supabase.auth.getUser();

  if (getUserError || !user) {
    return { error: "Sesi gagal diverifikasi. Silakan coba lagi." };
  }

  const profile = await findUserProfileByAuthId(user.id);
  if (!profile || !profile.isActive) {
    await supabase.auth.signOut();
    return {
      error: "Akun belum aktif atau tidak terdaftar. Hubungi Admin TU sekolah.",
    };
  }

  if (profile.role !== "super_admin") {
    if (!profile.schoolId) {
      await supabase.auth.signOut();
      return { error: "Akun belum terhubung dengan sekolah (tenant) mana pun." };
    }
    const school = await getSchoolAccessInfo(profile.schoolId);
    if (!school) {
      await supabase.auth.signOut();
      return { error: "Data sekolah tidak ditemukan." };
    }
    if (
      school.subscriptionStatus === "suspended" ||
      school.subscriptionStatus === "expired"
    ) {
      redirect(`/langganan-terblokir?status=${school.subscriptionStatus}`);
    }
  }

  redirect(getDefaultHomeRoute(profile.role));
}

/** Server Action untuk keluar dari sesi aktif. */
export async function logoutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}
