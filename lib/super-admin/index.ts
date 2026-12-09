import crypto from "node:crypto";
import { type SubscriptionStatus } from "@prisma/client";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/auth/supabase";
import { type TenantContext, assertRoleAccess } from "@/lib/auth/tenant";
import { type FeatureFlags, featureFlagsSchema } from "@/lib/db";
import { rawPrisma } from "@/lib/db/prisma";

export const createSchoolSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Nama sekolah minimal 3 karakter.")
    .max(120, "Nama sekolah maksimal 120 karakter."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Slug minimal 3 karakter.")
    .max(60, "Slug maksimal 60 karakter.")
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Slug hanya boleh huruf kecil, angka, dan tanda hubung (-)."
    ),
  address: z.string().trim().max(250).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
  subscriptionStatus: z.enum(["trial", "active", "suspended", "expired"]).default("trial"),
  maxStudents: z.coerce
    .number()
    .int("Kuota siswa harus bilangan bulat.")
    .min(1, "Kuota siswa minimal 1.")
    .max(100000, "Kuota siswa maksimal 100.000.")
    .default(500),
  adminName: z
    .string()
    .trim()
    .min(2, "Nama Admin TU minimal 2 karakter.")
    .max(100, "Nama Admin TU maksimal 100 karakter."),
  adminEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Format email Admin TU tidak valid."),
  adminPassword: z
    .string()
    .min(8, "Kata sandi Admin TU minimal 8 karakter.")
    .max(72, "Kata sandi maksimal 72 karakter."),
});

export type CreateSchoolInput = z.infer<typeof createSchoolSchema>;

export const updateSchoolSettingsSchema = z.object({
  schoolId: z.string().uuid("ID sekolah tidak valid."),
  subscriptionStatus: z.enum(["trial", "active", "suspended", "expired"]),
  maxStudents: z.coerce
    .number()
    .int("Kuota siswa harus bilangan bulat.")
    .min(1, "Kuota siswa minimal 1.")
    .max(100000, "Kuota siswa maksimal 100.000."),
  featureFlags: featureFlagsSchema,
});

export type UpdateSchoolSettingsInput = z.infer<typeof updateSchoolSettingsSchema>;

export interface SuperAdminSchoolItem {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  phone: string | null;
  subscriptionStatus: SubscriptionStatus;
  maxStudents: number;
  featureFlags: FeatureFlags;
  studentCount: number;
  userCount: number;
  createdAt: string;
}

export interface SuperAdminAuditItem {
  id: string;
  schoolId: string | null;
  schoolName: string | null;
  schoolSlug: string | null;
  actorName: string;
  actorEmail: string;
  action: string;
  entity: string;
  entityId: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

/** Memastikan pemanggil adalah `super_admin` sebelum mengeksekusi aksi lintas tenant. */
export function ensureSuperAdminContext(ctx: TenantContext): TenantContext {
  return assertRoleAccess(ctx, ["super_admin"]);
}

/**
 * Mengambil seluruh daftar sekolah beserta jumlah siswa dan feature flags tervalidasi.
 */
export async function listSchoolsForSuperAdmin(): Promise<SuperAdminSchoolItem[]> {
  const schools = await rawPrisma.school.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      address: true,
      phone: true,
      subscriptionStatus: true,
      maxStudents: true,
      featureFlags: true,
      createdAt: true,
      _count: {
        select: {
          students: true,
          users: true,
        },
      },
    },
  });

  return schools.map((s) => ({
    id: s.id,
    name: s.name,
    slug: s.slug,
    address: s.address,
    phone: s.phone,
    subscriptionStatus: s.subscriptionStatus,
    maxStudents: s.maxStudents,
    featureFlags: featureFlagsSchema.parse(
      s.featureFlags && typeof s.featureFlags === "object" ? s.featureFlags : {}
    ),
    studentCount: s._count.students,
    userCount: s._count.users,
    createdAt: s.createdAt.toISOString(),
  }));
}

/**
 * Mengambil riwayat log audit Super Admin terbaru (`audit_logs`).
 */
export async function listAuditLogsForSuperAdmin(
  limit = 40
): Promise<SuperAdminAuditItem[]> {
  const logs = await rawPrisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      schoolId: true,
      action: true,
      entity: true,
      entityId: true,
      metadata: true,
      createdAt: true,
      school: {
        select: { name: true, slug: true },
      },
      actor: {
        select: { name: true, email: true },
      },
    },
  });

  return logs.map((l) => ({
    id: l.id,
    schoolId: l.schoolId,
    schoolName: l.school?.name ?? null,
    schoolSlug: l.school?.slug ?? null,
    actorName: l.actor.name,
    actorEmail: l.actor.email,
    action: l.action,
    entity: l.entity,
    entityId: l.entityId,
    metadata:
      l.metadata && typeof l.metadata === "object" && !Array.isArray(l.metadata)
        ? (l.metadata as Record<string, unknown>)
        : null,
    createdAt: l.createdAt.toISOString(),
  }));
}

/**
 * Membuat sekolah baru sekaligus akun `school_admin` pertama di Supabase Auth + tabel `users`
 * secara atomik, dan mencatat aksi ke `audit_logs` (`TASKS.md` 2.2 & 2.4).
 */
export async function createSchoolWithAdmin(
  actorUserId: string,
  rawInput: CreateSchoolInput
): Promise<SuperAdminSchoolItem> {
  const input = createSchoolSchema.parse(rawInput);

  const [existingSlug, existingEmail] = await Promise.all([
    rawPrisma.school.findUnique({
      where: { slug: input.slug },
      select: { id: true },
    }),
    rawPrisma.user.findUnique({
      where: { email: input.adminEmail },
      select: { id: true },
    }),
  ]);

  if (existingSlug) {
    throw new Error(`Slug sekolah '${input.slug}' sudah digunakan.`);
  }
  if (existingEmail) {
    throw new Error(`Email '${input.adminEmail}' sudah terdaftar.`);
  }

  const schoolId = crypto.randomUUID();
  const supabaseAdmin = createSupabaseAdminClient();

  const { data: authCreated, error: authErr } =
    await supabaseAdmin.auth.admin.createUser({
      email: input.adminEmail,
      password: input.adminPassword,
      email_confirm: true,
      app_metadata: {
        role: "school_admin",
        school_id: schoolId,
      },
      user_metadata: {
        name: input.adminName,
      },
    });

  if (authErr || !authCreated.user) {
    throw new Error(
      `Gagal membuat akun Admin TU di Supabase Auth: ${authErr?.message ?? "Unknown error"}`
    );
  }

  const defaultFlags: FeatureFlags = {
    whatsapp_notification: false,
    online_payment_gateway: false,
    tahfidz_module: false,
    ppdb_online: false,
  };

  try {
    const school = await rawPrisma.$transaction(async (tx) => {
      const createdSchool = await tx.school.create({
        data: {
          id: schoolId,
          name: input.name,
          slug: input.slug,
          address: input.address || null,
          phone: input.phone || null,
          subscriptionStatus: input.subscriptionStatus,
          maxStudents: input.maxStudents,
          featureFlags: defaultFlags,
        },
      });

      await tx.user.create({
        data: {
          schoolId: createdSchool.id,
          authUserId: authCreated.user.id,
          name: input.adminName,
          email: input.adminEmail,
          role: "school_admin",
          isActive: true,
        },
      });

      await tx.auditLog.create({
        data: {
          schoolId: createdSchool.id,
          actorUserId,
          action: "CREATE_SCHOOL",
          entity: "schools",
          entityId: createdSchool.id,
          metadata: {
            name: createdSchool.name,
            slug: createdSchool.slug,
            subscriptionStatus: createdSchool.subscriptionStatus,
            maxStudents: createdSchool.maxStudents,
            adminEmail: input.adminEmail,
          },
        },
      });

      return createdSchool;
    });

    return {
      id: school.id,
      name: school.name,
      slug: school.slug,
      address: school.address,
      phone: school.phone,
      subscriptionStatus: school.subscriptionStatus,
      maxStudents: school.maxStudents,
      featureFlags: defaultFlags,
      studentCount: 0,
      userCount: 1,
      createdAt: school.createdAt.toISOString(),
    };
  } catch (err) {
    // Rollback user Supabase Auth jika transaksi database gagal
    await supabaseAdmin.auth.admin.deleteUser(authCreated.user.id);
    throw err;
  }
}

/**
 * Memperbarui `subscription_status`, `max_students`, dan `feature_flags` sekolah
 * serta mencatat perubahan ke `audit_logs` dalam satu transaksi (`TASKS.md` 2.3 & 2.4).
 */
export async function updateSchoolSettings(
  actorUserId: string,
  rawInput: UpdateSchoolSettingsInput
) {
  const input = updateSchoolSettingsSchema.parse(rawInput);

  return rawPrisma.$transaction(async (tx) => {
    const before = await tx.school.findUniqueOrThrow({
      where: { id: input.schoolId },
      select: {
        id: true,
        name: true,
        slug: true,
        subscriptionStatus: true,
        maxStudents: true,
        featureFlags: true,
      },
    });

    const beforeFlags = featureFlagsSchema.parse(
      before.featureFlags && typeof before.featureFlags === "object"
        ? before.featureFlags
        : {}
    );

    const updated = await tx.school.update({
      where: { id: input.schoolId },
      data: {
        subscriptionStatus: input.subscriptionStatus,
        maxStudents: input.maxStudents,
        featureFlags: input.featureFlags,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        subscriptionStatus: true,
        maxStudents: true,
        featureFlags: true,
      },
    });

    await tx.auditLog.create({
      data: {
        schoolId: updated.id,
        actorUserId,
        action: "UPDATE_SCHOOL_SETTINGS",
        entity: "schools",
        entityId: updated.id,
        metadata: {
          slug: updated.slug,
          before: {
            subscriptionStatus: before.subscriptionStatus,
            maxStudents: before.maxStudents,
            featureFlags: beforeFlags,
          },
          after: {
            subscriptionStatus: updated.subscriptionStatus,
            maxStudents: updated.maxStudents,
            featureFlags: input.featureFlags,
          },
        },
      },
    });

    return updated;
  });
}

/**
 * Helper pembaruan feature flags sekolah secara parsial (`CLAUDE.md` 3.2 & 3.4).
 * Jika `actorUserId` diberikan, perubahan turut dicatat ke `audit_logs`.
 */
export async function setSchoolFeatureFlags(
  schoolId: string,
  flags: Partial<FeatureFlags>,
  actorUserId?: string
) {
  const existing = await rawPrisma.school.findUniqueOrThrow({
    where: { id: schoolId },
    select: {
      id: true,
      slug: true,
      subscriptionStatus: true,
      maxStudents: true,
      featureFlags: true,
    },
  });

  const current = featureFlagsSchema.parse(
    existing.featureFlags && typeof existing.featureFlags === "object"
      ? existing.featureFlags
      : {}
  );

  const nextFlags = featureFlagsSchema.parse({ ...current, ...flags });

  if (actorUserId) {
    return updateSchoolSettings(actorUserId, {
      schoolId,
      subscriptionStatus: existing.subscriptionStatus,
      maxStudents: existing.maxStudents,
      featureFlags: nextFlags,
    });
  }

  return rawPrisma.school.update({
    where: { id: schoolId },
    data: { featureFlags: nextFlags },
    select: { id: true, featureFlags: true },
  });
}
