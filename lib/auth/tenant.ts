import { type SubscriptionStatus, type UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import { findUserProfileByAuthId, getSchoolAccessInfo } from "@/lib/db";
import { createSupabaseServerClient } from "./supabase";

export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor(message = "Sesi tidak valid atau belum masuk.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Anda tidak memiliki izin untuk mengakses modul ini.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class SubscriptionBlockedError extends Error {
  readonly status = 403;
  readonly subscriptionStatus: SubscriptionStatus;
  constructor(subscriptionStatus: SubscriptionStatus) {
    super(
      `Akses sekolah diblokir karena status langganan: ${subscriptionStatus}.`
    );
    this.name = "SubscriptionBlockedError";
    this.subscriptionStatus = subscriptionStatus;
  }
}

export interface TenantContext {
  userId: string;
  authUserId: string;
  name: string;
  email: string;
  role: UserRole;
  schoolId: string | null;
  schoolName: string | null;
  subscriptionStatus: SubscriptionStatus | null;
}

export interface SchoolTenantContext extends TenantContext {
  schoolId: string;
  schoolName: string;
  subscriptionStatus: SubscriptionStatus;
}

/** Rute beranda default untuk setiap role (`PRD.md` bagian 2). */
export function getDefaultHomeRoute(role: UserRole): string {
  switch (role) {
    case "super_admin":
      return "/super-admin";
    case "school_admin":
      return "/tu";
    case "treasurer":
      return "/bendahara";
    case "teacher":
      return "/guru";
  }
}

export interface TenantResolutionDeps {
  getAuthUserId: () => Promise<string | null>;
  findProfileByAuthId: typeof findUserProfileByAuthId;
  getSchoolById: typeof getSchoolAccessInfo;
}

/**
 * Menyelesaikan konteks tenant terverifikasi dari ID autentikasi server.
 * Diekspor terpisah agar logika RBAC dan guard langganan mudah diuji secara unit.
 */
export async function resolveTenantContext(
  deps: TenantResolutionDeps
): Promise<TenantContext> {
  const authUserId = await deps.getAuthUserId();
  if (!authUserId) {
    throw new UnauthorizedError();
  }

  const profile = await deps.findProfileByAuthId(authUserId);
  if (!profile || !profile.isActive) {
    throw new UnauthorizedError("Akun pengguna tidak ditemukan atau nonaktif.");
  }

  if (profile.role === "super_admin") {
    if (profile.schoolId !== null) {
      throw new ForbiddenError("Konfigurasi super_admin tidak valid.");
    }
    return {
      userId: profile.id,
      authUserId: profile.authUserId,
      name: profile.name,
      email: profile.email,
      role: profile.role,
      schoolId: null,
      schoolName: null,
      subscriptionStatus: null,
    };
  }

  if (!profile.schoolId) {
    throw new ForbiddenError("Akun sekolah belum tertaut ke tenant mana pun.");
  }

  const school = await deps.getSchoolById(profile.schoolId);
  if (!school) {
    throw new ForbiddenError("Sekolah (tenant) tidak ditemukan.");
  }

  if (
    school.subscriptionStatus === "suspended" ||
    school.subscriptionStatus === "expired"
  ) {
    throw new SubscriptionBlockedError(school.subscriptionStatus);
  }

  return {
    userId: profile.id,
    authUserId: profile.authUserId,
    name: profile.name,
    email: profile.email,
    role: profile.role,
    schoolId: school.id,
    schoolName: school.name,
    subscriptionStatus: school.subscriptionStatus,
  };
}

/** Memvalidasi role konteks terhadap daftar role yang diizinkan. */
export function assertRoleAccess(
  ctx: TenantContext,
  allowedRoles: readonly UserRole[]
): TenantContext {
  if (!allowedRoles.includes(ctx.role)) {
    throw new ForbiddenError();
  }
  return ctx;
}

/** Memastikan konteks berasal dari akun sekolah aktif dengan `schoolId` non-null. */
export function assertSchoolRoleAccess(
  ctx: TenantContext,
  allowedRoles: readonly Exclude<UserRole, "super_admin">[]
): SchoolTenantContext {
  assertRoleAccess(ctx, allowedRoles);
  if (!ctx.schoolId || !ctx.schoolName || !ctx.subscriptionStatus) {
    throw new ForbiddenError("Konteks sekolah tidak valid.");
  }
  return ctx as SchoolTenantContext;
}

/**
 * Mengambil dan memverifikasi konteks sesi + tenant di server (`CLAUDE.md` 2.1 & 3.1).
 *
 * Selalu memverifikasi sesi lewat `supabase.auth.getUser()`, bukan membaca cookie/JWT mentah.
 * `schoolId` diambil dari profil database server, tidak pernah dari input client.
 */
export async function getTenantContext(): Promise<TenantContext> {
  return resolveTenantContext({
    getAuthUserId: async () => {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      return error || !user ? null : user.id;
    },
    findProfileByAuthId: findUserProfileByAuthId,
    getSchoolById: getSchoolAccessInfo,
  });
}

/**
 * Memastikan pengguna aktif memiliki salah satu role yang diizinkan (`CLAUDE.md` 4).
 * Wajib dipanggil sebagai baris pertama di Server Actions / Route Handlers terproteksi.
 */
export async function requireRole(
  allowedRoles: readonly UserRole[]
): Promise<TenantContext> {
  const ctx = await getTenantContext();
  return assertRoleAccess(ctx, allowedRoles);
}

/**
 * Versi `requireRole` khusus akun sekolah yang menjamin `schoolId` bertipe `string` (non-null).
 */
export async function requireSchoolRole(
  allowedRoles: readonly Exclude<UserRole, "super_admin">[]
): Promise<SchoolTenantContext> {
  const ctx = await getTenantContext();
  return assertSchoolRoleAccess(ctx, allowedRoles);
}

/**
 * Guard untuk Server Component halaman: otomatis redirect ke `/login`,
 * `/langganan-terblokir`, atau beranda role jika akses tidak sesuai.
 */
export async function requirePageRole(
  allowedRoles: readonly UserRole[]
): Promise<TenantContext> {
  let ctx: TenantContext;
  try {
    ctx = await getTenantContext();
  } catch (err) {
    if (err instanceof SubscriptionBlockedError) {
      redirect(`/langganan-terblokir?status=${err.subscriptionStatus}`);
    }
    redirect("/login");
  }

  if (!allowedRoles.includes(ctx.role)) {
    redirect(getDefaultHomeRoute(ctx.role));
  }

  return ctx;
}
