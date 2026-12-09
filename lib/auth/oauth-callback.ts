import { type SubscriptionStatus, type UserRole } from "@prisma/client";
import { getDefaultHomeRoute } from "./tenant";

export interface OAuthUserProfile {
  id: string;
  schoolId: string | null;
  authUserId: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export interface OAuthSchoolAccess {
  id: string;
  subscriptionStatus: SubscriptionStatus;
}

export interface ResolveOAuthLoginDeps {
  authUser: {
    id: string;
    email?: string | null;
  };
  findProfileByEmail: (email: string) => Promise<OAuthUserProfile | null>;
  linkAuthUserId: (userId: string, authUserId: string) => Promise<unknown>;
  getSchoolById: (schoolId: string) => Promise<OAuthSchoolAccess | null>;
  signOut: () => Promise<void>;
  cleanupUninvitedAuthUser?: (authUserId: string) => Promise<void>;
  syncAuthMetadata?: (
    authUserId: string,
    meta: { role: UserRole; schoolId: string | null }
  ) => Promise<void>;
}

export interface ResolveOAuthLoginResult {
  outcome: "success" | "rejected" | "blocked";
  redirectTo: string;
  role?: UserRole;
  schoolId?: string | null;
}

function loginErrorRedirect(message: string): string {
  return `/login?error=${encodeURIComponent(message)}`;
}

/**
 * Menegakkan kebijakan Strict Invite-Only untuk login Google OAuth (`CLAUDE.md` & RBAC):
 * - Hanya email yang sudah terdaftar dan `isActive = true` di tabel `users` yang diizinkan masuk.
 * - Email asing langsung di-signOut dan dibersihkan dari Auth agar tidak menghalangi undangan nanti.
 * - Menautkan `auth_user_id` jika belum sama, lalu memeriksa `subscription_status` sekolah.
 */
export async function resolveOAuthLogin(
  deps: ResolveOAuthLoginDeps
): Promise<ResolveOAuthLoginResult> {
  const normalizedEmail = deps.authUser.email?.trim().toLowerCase() ?? "";
  if (!deps.authUser.id || !normalizedEmail) {
    await deps.signOut();
    return {
      outcome: "rejected",
      redirectTo: loginErrorRedirect(
        "Email akun Google tidak ditemukan. Silakan gunakan akun lain."
      ),
    };
  }

  const profile = await deps.findProfileByEmail(normalizedEmail);
  if (!profile) {
    await deps.signOut();
    if (deps.cleanupUninvitedAuthUser) {
      await deps.cleanupUninvitedAuthUser(deps.authUser.id);
    }
    return {
      outcome: "rejected",
      redirectTo: loginErrorRedirect(
        "Akun Google ini belum terdaftar di sistem sekolah. Hubungi Admin TU."
      ),
    };
  }

  if (!profile.isActive) {
    await deps.signOut();
    return {
      outcome: "rejected",
      redirectTo: loginErrorRedirect(
        "Akun Anda berstatus nonaktif. Hubungi Admin TU sekolah."
      ),
    };
  }

  if (!profile.authUserId || profile.authUserId !== deps.authUser.id) {
    await deps.linkAuthUserId(profile.id, deps.authUser.id);
    if (deps.syncAuthMetadata) {
      await deps.syncAuthMetadata(deps.authUser.id, {
        role: profile.role,
        schoolId: profile.schoolId,
      });
    }
  }

  if (profile.role === "super_admin") {
    if (profile.schoolId !== null) {
      await deps.signOut();
      return {
        outcome: "rejected",
        redirectTo: loginErrorRedirect("Konfigurasi super_admin tidak valid."),
      };
    }

    return {
      outcome: "success",
      redirectTo: getDefaultHomeRoute(profile.role),
      role: profile.role,
      schoolId: null,
    };
  }

  if (!profile.schoolId) {
    await deps.signOut();
    return {
      outcome: "rejected",
      redirectTo: loginErrorRedirect(
        "Akun belum terhubung dengan sekolah (tenant) mana pun."
      ),
    };
  }

  const school = await deps.getSchoolById(profile.schoolId);
  if (!school) {
    await deps.signOut();
    return {
      outcome: "rejected",
      redirectTo: loginErrorRedirect("Data sekolah (tenant) tidak ditemukan."),
    };
  }

  if (
    school.subscriptionStatus === "suspended" ||
    school.subscriptionStatus === "expired"
  ) {
    return {
      outcome: "blocked",
      redirectTo: `/langganan-terblokir?status=${school.subscriptionStatus}`,
      role: profile.role,
      schoolId: school.id,
    };
  }

  return {
    outcome: "success",
    redirectTo: getDefaultHomeRoute(profile.role),
    role: profile.role,
    schoolId: school.id,
  };
}
