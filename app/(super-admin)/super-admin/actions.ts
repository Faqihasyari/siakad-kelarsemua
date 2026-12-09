"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import {
  createSchoolSchema,
  createSchoolWithAdmin,
  updateSchoolSettings,
  updateSchoolSettingsSchema,
} from "@/lib/super-admin";

export interface SuperAdminActionResult {
  ok: boolean;
  message: string;
}

/**
 * Server Action: Tambah sekolah baru + akun `school_admin` pertama (`TASKS.md` 2.2).
 * Wajib memanggil `requireRole(["super_admin"])` pada baris pertama (`CLAUDE.md` 4).
 */
export async function createSchoolAction(
  _prevState: SuperAdminActionResult,
  formData: FormData
): Promise<SuperAdminActionResult> {
  const ctx = await requireRole(["super_admin"]);

  const parsed = createSchoolSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    address: formData.get("address") ?? "",
    phone: formData.get("phone") ?? "",
    subscriptionStatus: formData.get("subscriptionStatus") ?? "trial",
    maxStudents: formData.get("maxStudents") ?? 500,
    adminName: formData.get("adminName"),
    adminEmail: formData.get("adminEmail"),
    adminPassword: formData.get("adminPassword"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data sekolah tidak valid.",
    };
  }

  try {
    const created = await createSchoolWithAdmin(ctx.userId, parsed.data);
    revalidatePath("/super-admin");
    return {
      ok: true,
      message: `Sekolah ${created.name} dan akun Admin TU berhasil dibuat.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "Gagal menambahkan sekolah baru.",
    };
  }
}

/**
 * Server Action: Perbarui status langganan, kuota siswa, dan feature flags (`TASKS.md` 2.3 & 2.4).
 * Wajib memanggil `requireRole(["super_admin"])` pada baris pertama (`CLAUDE.md` 4).
 */
export async function updateSchoolSettingsAction(
  payload: unknown
): Promise<SuperAdminActionResult> {
  const ctx = await requireRole(["super_admin"]);

  const parsed = updateSchoolSettingsSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Pengaturan tenant tidak valid.",
    };
  }

  try {
    const updated = await updateSchoolSettings(ctx.userId, parsed.data);
    revalidatePath("/super-admin");
    return {
      ok: true,
      message: `Pengaturan ${updated.name} berhasil disimpan dan dicatat di audit_logs.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "Gagal memperbarui pengaturan sekolah.",
    };
  }
}
