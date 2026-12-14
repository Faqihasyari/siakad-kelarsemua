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

export const LOGIN_ERROR_MESSAGES = {
  oauth_failed: "Login dengan Google dibatalkan atau gagal diproses.",
  oauth_unverified: "Sesi Google OAuth gagal diverifikasi. Silakan coba lagi.",
  google_email_missing:
    "Email akun Google tidak ditemukan. Silakan gunakan akun lain.",
  google_unregistered:
    "Akun Google ini belum terdaftar di sistem sekolah. Hubungi Admin TU.",
  account_inactive:
    "Akun Anda berstatus nonaktif. Hubungi Admin TU sekolah.",
  invalid_super_admin: "Konfigurasi super_admin tidak valid.",
  tenant_missing: "Akun belum terhubung dengan sekolah (tenant) mana pun.",
  school_not_found: "Data sekolah (tenant) tidak ditemukan.",
} as const;

export type LoginErrorCode = keyof typeof LOGIN_ERROR_MESSAGES;

/** Memetakan kode error URL `/login?error=...` ke pesan statis agar kebal content spoofing. */
export function resolveLoginErrorMessage(
  rawCode: string | null | undefined
): string | null {
  if (!rawCode) return null;
  const trimmed = rawCode.trim();
  if (Object.hasOwn(LOGIN_ERROR_MESSAGES, trimmed)) {
    return LOGIN_ERROR_MESSAGES[trimmed as LoginErrorCode];
  }
  return null;
}

function loginErrorRedirect(code: LoginErrorCode): string {
  return `/login?error=${code}`;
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
      redirectTo: loginErrorRedirect("google_email_missing"),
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
      redirectTo: loginErrorRedirect("google_unregistered"),
    };
  }

  if (!profile.isActive) {
    await deps.signOut();
    return {
      outcome: "rejected",
      redirectTo: loginErrorRedirect("account_inactive"),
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
        redirectTo: loginErrorRedirect("invalid_super_admin"),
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
      redirectTo: loginErrorRedirect("tenant_missing"),
    };
  }

  const school = await deps.getSchoolById(profile.schoolId);
  if (!school) {
    await deps.signOut();
    return {
      outcome: "rejected",
      redirectTo: loginErrorRedirect("school_not_found"),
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
