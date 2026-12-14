import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LOGIN_ERROR_MESSAGES,
  resolveLoginErrorMessage,
  resolveOAuthLogin,
  type OAuthUserProfile,
} from "./oauth-callback";

const schoolId = "11111111-1111-4111-8111-111111111111";

function makeProfile(
  overrides: Partial<OAuthUserProfile> = {}
): OAuthUserProfile {
  return {
    id: "user-1",
    schoolId,
    authUserId: "auth-google-1",
    name: "Guru Sekolah",
    email: "guru7a@smp-harapan.demo.id",
    role: "teacher",
    isActive: true,
    ...overrides,
  };
}

describe("Google OAuth Callback (Strict Invite-Only & Guard Langganan)", () => {
  it("mengizinkan email Google terdaftar & aktif dan menautkan auth_user_id baru", async () => {
    let linkedWith: { userId: string; authUserId: string } | null = null;
    let syncedMeta: { role: string; schoolId: string | null } | null = null;
    let signedOut = false;

    const result = await resolveOAuthLogin({
      authUser: { id: "auth-oauth-baru", email: "GURU7A@smp-harapan.demo.id" },
      findProfileByEmail: async (email) => {
        assert.equal(email, "guru7a@smp-harapan.demo.id");
        return makeProfile({ authUserId: "auth-lama", role: "teacher" });
      },
      linkAuthUserId: async (userId, authUserId) => {
        linkedWith = { userId, authUserId };
      },
      syncAuthMetadata: async (_authId, meta) => {
        syncedMeta = meta;
      },
      getSchoolById: async (id) => ({
        id,
        subscriptionStatus: "active",
      }),
      signOut: async () => {
        signedOut = true;
      },
    });

    assert.equal(signedOut, false);
    assert.deepEqual(linkedWith, {
      userId: "user-1",
      authUserId: "auth-oauth-baru",
    });
    assert.deepEqual(syncedMeta, { role: "teacher", schoolId });
    assert.equal(result.outcome, "success");
    assert.equal(result.redirectTo, "/guru");
  });

  it("menolak email Gmail asing, memanggil signOut + cleanup Auth, dan redirect ke /login?error=...", async () => {
    let signedOut = false;
    let cleanedAuthId: string | null = null;

    const result = await resolveOAuthLogin({
      authUser: { id: "auth-stranger-1", email: "stranger@gmail.com" },
      findProfileByEmail: async () => null,
      linkAuthUserId: async () => {
        throw new Error("Tidak boleh menautkan akun asing");
      },
      getSchoolById: async () => null,
      signOut: async () => {
        signedOut = true;
      },
      cleanupUninvitedAuthUser: async (authUserId) => {
        cleanedAuthId = authUserId;
      },
    });

    assert.equal(signedOut, true);
    assert.equal(cleanedAuthId, "auth-stranger-1");
    assert.equal(result.outcome, "rejected");
    assert.equal(result.redirectTo, "/login?error=google_unregistered");
  });

  it("menolak akun terdaftar yang berstatus nonaktif tanpa menghapus auth user berprofil", async () => {
    let signedOut = false;
    let cleanupCalled = false;

    const result = await resolveOAuthLogin({
      authUser: { id: "auth-off", email: "nonaktif@smp-harapan.demo.id" },
      findProfileByEmail: async () =>
        makeProfile({ authUserId: "auth-off", isActive: false }),
      linkAuthUserId: async () => {},
      getSchoolById: async () => ({ id: schoolId, subscriptionStatus: "active" }),
      signOut: async () => {
        signedOut = true;
      },
      cleanupUninvitedAuthUser: async () => {
        cleanupCalled = true;
      },
    });

    assert.equal(signedOut, true);
    assert.equal(cleanupCalled, false);
    assert.equal(result.outcome, "rejected");
    assert.equal(result.redirectTo, "/login?error=account_inactive");
  });

  it("mengarahkan sekolah suspended atau expired ke /langganan-terblokir", async () => {
    for (const status of ["suspended", "expired"] as const) {
      const result = await resolveOAuthLogin({
        authUser: { id: "auth-1", email: "tu@smp-harapan.demo.id" },
        findProfileByEmail: async () =>
          makeProfile({ authUserId: "auth-1", role: "school_admin" }),
        linkAuthUserId: async () => {},
        getSchoolById: async (id) => ({ id, subscriptionStatus: status }),
        signOut: async () => {},
      });

      assert.equal(result.outcome, "blocked");
      assert.equal(result.redirectTo, `/langganan-terblokir?status=${status}`);
    }
  });

  it("mengizinkan akun super_admin aktif tanpa school_id ke /super-admin", async () => {
    const result = await resolveOAuthLogin({
      authUser: { id: "auth-sa", email: "superadmin@sekolah-demo.id" },
      findProfileByEmail: async () =>
        makeProfile({
          authUserId: "auth-sa",
          role: "super_admin",
          schoolId: null,
        }),
      linkAuthUserId: async () => {},
      getSchoolById: async () => null,
      signOut: async () => {},
    });

    assert.equal(result.outcome, "success");
    assert.equal(result.redirectTo, "/super-admin");
  });

  it("memetakan kode error /login secara ketat dan mengabaikan teks spoofing sembarang", () => {
    assert.equal(
      resolveLoginErrorMessage("google_unregistered"),
      LOGIN_ERROR_MESSAGES.google_unregistered
    );
    assert.equal(
      resolveLoginErrorMessage("account_inactive"),
      LOGIN_ERROR_MESSAGES.account_inactive
    );
    assert.equal(
      resolveLoginErrorMessage("Transfer ke rekening penipu sekarang"),
      null
    );
    assert.equal(resolveLoginErrorMessage("<script>alert(1)</script>"), null);
    assert.equal(resolveLoginErrorMessage(""), null);
  });
});
