import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, describe, it } from "node:test";
import {
  ForbiddenError,
  SubscriptionBlockedError,
  resolveTenantContext,
  type TenantContext,
} from "@/lib/auth/tenant";
import {
  featureFlagsSchema,
  getSchoolAccessInfo,
  isFeatureEnabled,
} from "@/lib/db";
import { rawPrisma } from "@/lib/db/prisma";
import {
  createSchoolSchema,
  ensureSuperAdminContext,
  setSchoolFeatureFlags,
  updateSchoolSettings,
  updateSchoolSettingsSchema,
} from "@/lib/super-admin";

function makeContext(role: TenantContext["role"]): TenantContext {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    authUserId: "00000000-0000-4000-8000-000000000002",
    name: `Pengguna ${role}`,
    email: `${role}@sekolah-demo.id`,
    role,
    schoolId: role === "super_admin" ? null : "00000000-0000-4000-8000-000000000010",
    schoolName: role === "super_admin" ? null : "SMP Demo",
    subscriptionStatus: role === "super_admin" ? null : "active",
  };
}

describe("Unit Test Panel Super Admin (RBAC & Zod)", () => {
  it("ensureSuperAdminContext menolak role selain super_admin", () => {
    const blockedRoles: TenantContext["role"][] = [
      "school_admin",
      "treasurer",
      "teacher",
    ];

    for (const role of blockedRoles) {
      assert.throws(
        () => ensureSuperAdminContext(makeContext(role)),
        ForbiddenError,
        `Role ${role} seharusnya ditolak dari modul Super Admin`
      );
    }

    const allowed = ensureSuperAdminContext(makeContext("super_admin"));
    assert.equal(allowed.role, "super_admin");
    assert.equal(allowed.schoolId, null);
  });

  it("createSchoolSchema memvalidasi slug, kuota, dan kredensial Admin TU", () => {
    const invalidSlug = createSchoolSchema.safeParse({
      name: "SMA Uji Validasi",
      slug: "SMA Tidak Valid!",
      adminName: "Budi",
      adminEmail: "tu@uji.sch.id",
      adminPassword: "Password123!",
    });
    assert.equal(invalidSlug.success, false);

    const shortPass = createSchoolSchema.safeParse({
      name: "SMA Uji Validasi",
      slug: "sma-uji-validasi",
      adminName: "Budi",
      adminEmail: "tu@uji.sch.id",
      adminPassword: "123",
    });
    assert.equal(shortPass.success, false);

    const valid = createSchoolSchema.parse({
      name: "SMA Uji Validasi",
      slug: "sma-uji-validasi",
      adminName: "Budi Santoso",
      adminEmail: "TU@UJI.SCH.ID",
      adminPassword: "Password123!",
    });
    assert.equal(valid.subscriptionStatus, "trial");
    assert.equal(valid.maxStudents, 500);
    assert.equal(valid.adminEmail, "tu@uji.sch.id");
  });

  it("updateSchoolSettingsSchema menolak kuota <= 0 dan ID sekolah tidak valid", () => {
    const invalid = updateSchoolSettingsSchema.safeParse({
      schoolId: "bukan-uuid",
      subscriptionStatus: "active",
      maxStudents: 0,
      featureFlags: featureFlagsSchema.parse({}),
    });
    assert.equal(invalid.success, false);
  });
});

describe("Integration Test Panel Super Admin (Supabase)", () => {
  after(async () => {
    await rawPrisma.$disconnect();
  });

  it("mengubah status langganan, feature flags, memblokir tenant suspended, dan mencatat audit_logs", async () => {
    const superAdmin = await rawPrisma.user.findFirst({
      where: { role: "super_admin", isActive: true },
      select: { id: true },
    });
    assert.ok(superAdmin, "Akun super_admin demo harus tersedia dari seed");

    // Buat sekolah terisolasi khusus tes ini agar paralelisme test lain tetap aman
    const suffix = crypto.randomUUID().slice(0, 8);
    const tempSchool = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji Super Admin ${suffix}`,
        slug: `uji-super-admin-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 300,
        featureFlags: featureFlagsSchema.parse({}),
      },
    });

    const tempSchoolAdmin = await rawPrisma.user.create({
      data: {
        schoolId: tempSchool.id,
        authUserId: `test-auth-${suffix}`,
        name: "Admin Uji Terisolasi",
        email: `admin-${suffix}@uji-sa.sch.id`,
        role: "school_admin",
        isActive: true,
      },
      select: {
        id: true,
        authUserId: true,
        schoolId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    try {
      // 1. Ubah langganan ke suspended + aktifkan WA & Payment Gateway + ubah kuota
      await updateSchoolSettings(superAdmin.id, {
        schoolId: tempSchool.id,
        subscriptionStatus: "suspended",
        maxStudents: 650,
        featureFlags: {
          whatsapp_notification: true,
          online_payment_gateway: true,
          tahfidz_module: false,
          ppdb_online: false,
        },
      });

      assert.equal(
        await isFeatureEnabled(tempSchool.id, "whatsapp_notification"),
        true
      );
      assert.equal(
        await isFeatureEnabled(tempSchool.id, "online_payment_gateway"),
        true
      );

      // 2. Pastikan pengguna sekolah tersebut langsung terblokir oleh guard sesi
      await assert.rejects(
        () =>
          resolveTenantContext({
            getAuthUserId: async () => tempSchoolAdmin.authUserId,
            findProfileByAuthId: async () => tempSchoolAdmin,
            getSchoolById: getSchoolAccessInfo,
          }),
        (err: unknown) =>
          err instanceof SubscriptionBlockedError &&
          err.subscriptionStatus === "suspended"
      );

      // 3. Pastikan toggle parsial via setSchoolFeatureFlags memperbarui flag & menambah log
      await setSchoolFeatureFlags(
        tempSchool.id,
        { whatsapp_notification: false },
        superAdmin.id
      );
      assert.equal(
        await isFeatureEnabled(tempSchool.id, "whatsapp_notification"),
        false
      );
      assert.equal(
        await isFeatureEnabled(tempSchool.id, "online_payment_gateway"),
        true
      );

      // 4. Pastikan kedua perubahan tercatat ke audit_logs
      const logs = await rawPrisma.auditLog.findMany({
        where: {
          schoolId: tempSchool.id,
          actorUserId: superAdmin.id,
          action: "UPDATE_SCHOOL_SETTINGS",
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, metadata: true },
      });

      assert.equal(logs.length, 2, "Tepat 2 entri audit_logs harus tercatat");
      const latestMeta = logs[0]?.metadata as
        | { before?: { subscriptionStatus?: string }; after?: { maxStudents?: number } }
        | null;
      assert.equal(latestMeta?.after?.maxStudents, 650);
    } finally {
      await rawPrisma.auditLog.deleteMany({
        where: { schoolId: tempSchool.id },
      });
      await rawPrisma.user.deleteMany({
        where: { schoolId: tempSchool.id },
      });
      await rawPrisma.school.delete({
        where: { id: tempSchool.id },
      });
    }
  });
});
