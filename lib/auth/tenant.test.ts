import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assertRoleAccess,
  assertSchoolRoleAccess,
  ForbiddenError,
  getDefaultHomeRoute,
  resolveTenantContext,
  SubscriptionBlockedError,
  UnauthorizedError,
} from "./tenant";

describe("lib/auth RBAC & guard status langganan", () => {
  const baseSchool = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "SMP Harapan Nusantara",
    slug: "smp-harapan",
    subscriptionStatus: "active" as const,
    maxStudents: 500,
    featureFlags: {
      whatsapp_notification: false,
      online_payment_gateway: false,
      tahfidz_module: false,
      ppdb_online: false,
    },
  };

  it("menolak sesi tanpa user autentik (UnauthorizedError)", async () => {
    await assert.rejects(
      () =>
        resolveTenantContext({
          getAuthUserId: async () => null,
          findProfileByAuthId: async () => null,
          getSchoolById: async () => null,
        }),
      UnauthorizedError
    );
  });

  it("menolak akun nonaktif", async () => {
    await assert.rejects(
      () =>
        resolveTenantContext({
          getAuthUserId: async () => "auth-1",
          findProfileByAuthId: async () => ({
            id: "u-1",
            schoolId: baseSchool.id,
            authUserId: "auth-1",
            name: "User Nonaktif",
            email: "off@demo.id",
            role: "treasurer",
            isActive: false,
          }),
          getSchoolById: async () => baseSchool,
        }),
      UnauthorizedError
    );
  });

  it("memblokir sekolah berstatus suspended atau expired (SubscriptionBlockedError)", async () => {
    for (const blockedStatus of ["suspended", "expired"] as const) {
      await assert.rejects(
        () =>
          resolveTenantContext({
            getAuthUserId: async () => "auth-2",
            findProfileByAuthId: async () => ({
              id: "u-2",
              schoolId: baseSchool.id,
              authUserId: "auth-2",
              name: "Bendahara",
              email: "bendahara@demo.id",
              role: "treasurer",
              isActive: true,
            }),
            getSchoolById: async () => ({
              ...baseSchool,
              subscriptionStatus: blockedStatus,
            }),
          }),
        (err: unknown) =>
          err instanceof SubscriptionBlockedError &&
          err.subscriptionStatus === blockedStatus
      );
    }
  });

  it("mengizinkan status trial dan active serta mengembalikan schoolId dari server", async () => {
    for (const okStatus of ["trial", "active"] as const) {
      const ctx = await resolveTenantContext({
        getAuthUserId: async () => "auth-3",
        findProfileByAuthId: async () => ({
          id: "u-3",
          schoolId: baseSchool.id,
          authUserId: "auth-3",
          name: "Staf TU",
          email: "tu@demo.id",
          role: "school_admin",
          isActive: true,
        }),
        getSchoolById: async () => ({
          ...baseSchool,
          subscriptionStatus: okStatus,
        }),
      });

      assert.equal(ctx.schoolId, baseSchool.id);
      assert.equal(ctx.role, "school_admin");
      assert.equal(ctx.subscriptionStatus, okStatus);
    }
  });

  it("menegakkan RBAC untuk setiap role termasuk penolakan lintas peran", () => {
    const teacherCtx = {
      userId: "u-4",
      authUserId: "auth-4",
      name: "Wali Kelas",
      email: "guru@demo.id",
      role: "teacher" as const,
      schoolId: baseSchool.id,
      schoolName: baseSchool.name,
      subscriptionStatus: "active" as const,
    };

    assert.equal(assertSchoolRoleAccess(teacherCtx, ["teacher"]).role, "teacher");
    assert.throws(
      () => assertRoleAccess(teacherCtx, ["treasurer", "school_admin"]),
      ForbiddenError
    );

    const superAdminCtx = {
      userId: "u-0",
      authUserId: "auth-0",
      name: "Super Admin",
      email: "sa@demo.id",
      role: "super_admin" as const,
      schoolId: null,
      schoolName: null,
      subscriptionStatus: null,
    };
    assert.equal(
      assertRoleAccess(superAdminCtx, ["super_admin"]).schoolId,
      null
    );
    assert.equal(getDefaultHomeRoute("super_admin"), "/super-admin");
    assert.equal(getDefaultHomeRoute("school_admin"), "/tu");
    assert.equal(getDefaultHomeRoute("treasurer"), "/bendahara");
    assert.equal(getDefaultHomeRoute("teacher"), "/guru");
  });
});
