import { NextResponse } from "next/server";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  resolveOAuthLogin,
} from "@/lib/auth";
import {
  findUserProfileByEmail,
  getSchoolAccessInfo,
  linkUserAuthIdById,
} from "@/lib/db";

/**
 * Callback Google OAuth (`/auth/callback`).
 * Menukar PKCE `code` dengan sesi Supabase lalu menegakkan kebijakan Strict Invite-Only,
 * penautan `auth_user_id`, guard langganan sekolah, serta redirect sesuai peran.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const oauthError = requestUrl.searchParams.get("error");

  if (oauthError || !code) {
    const loginUrl = new URL("/login", requestUrl.origin);
    loginUrl.searchParams.set(
      "error",
      "Login dengan Google dibatalkan atau gagal diproses."
    );
    return NextResponse.redirect(loginUrl);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    const loginUrl = new URL("/login", requestUrl.origin);
    loginUrl.searchParams.set(
      "error",
      "Sesi Google OAuth gagal diverifikasi. Silakan coba lagi."
    );
    return NextResponse.redirect(loginUrl);
  }

  const adminClient = createSupabaseAdminClient();
  const outcome = await resolveOAuthLogin({
    authUser: {
      id: data.user.id,
      email: data.user.email,
    },
    findProfileByEmail: findUserProfileByEmail,
    linkAuthUserId: linkUserAuthIdById,
    getSchoolById: getSchoolAccessInfo,
    signOut: async () => {
      await supabase.auth.signOut();
    },
    cleanupUninvitedAuthUser: async (authUserId) => {
      await adminClient.auth.admin.deleteUser(authUserId).catch(() => {});
    },
    syncAuthMetadata: async (authUserId, meta) => {
      await adminClient.auth.admin
        .updateUserById(authUserId, {
          app_metadata: {
            role: meta.role,
            school_id: meta.schoolId,
          },
        })
        .catch(() => {});
    },
  });

  return NextResponse.redirect(new URL(outcome.redirectTo, requestUrl.origin));
}
