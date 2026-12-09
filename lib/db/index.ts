import {
  type IntegrationMode,
  Prisma,
  type PaymentTxStatus,
  type SubscriptionStatus,
  type UserRole,
} from "@prisma/client";
import { z } from "zod";
import { rawPrisma } from "./prisma";

/** Daftar model operasional yang wajib diisolasi oleh `schoolId` (`DATABASE.md` bagian 1 & 2). */
const TENANT_SCOPED_MODELS = new Set<string>([
  "AcademicYear",
  "Class",
  "Student",
  "Subject",
  "FeeType",
  "Invoice",
  "Payment",
  "PaymentTransaction",
  "Attendance",
  "Grade",
  "WaLog",
]);

const uuidSchema = z.string().uuid("schoolId tidak valid.");

export const featureFlagsSchema = z.object({
  whatsapp_notification: z.boolean().catch(false),
  online_payment_gateway: z.boolean().catch(false),
  tahfidz_module: z.boolean().catch(false),
  ppdb_online: z.boolean().catch(false),
});

export type FeatureFlags = z.infer<typeof featureFlagsSchema>;
export type FeatureFlagName = keyof FeatureFlags;

type RecordArgs = Record<string, unknown>;

function injectSchoolIdToWhere(where: unknown, schoolId: string): RecordArgs {
  if (where && typeof where === "object" && !Array.isArray(where)) {
    return { ...(where as RecordArgs), schoolId };
  }
  return { schoolId };
}

function injectSchoolIdToData(data: unknown, schoolId: string): unknown {
  if (Array.isArray(data)) {
    return data.map((item) => injectSchoolIdToData(item, schoolId));
  }
  if (data && typeof data === "object") {
    return { ...(data as RecordArgs), schoolId };
  }
  return data;
}

/**
 * Prisma Client Extension untuk isolasi tenant mutlak (`CLAUDE.md` 3.1).
 *
 * Setiap operasi baca/tulis/ubah/hapus pada model operasional otomatis disuntikkan
 * filter `schoolId` dari sesi server yang terverifikasi.
 * Operasi `findUnique`/`findUniqueOrThrow` dialihkan ke `findFirst`/`findFirstOrThrow`
 * dengan `schoolId` agar lookup `{ where: { id } }` dari client tidak pernah menembus tenant.
 */
function createTenantClient(rawSchoolId: string) {
  const schoolId = uuidSchema.parse(rawSchoolId);

  return rawPrisma.$extends({
    name: "tenant-isolation",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) {
            return query(args);
          }

          const mutableArgs: RecordArgs =
            args && typeof args === "object" ? { ...(args as RecordArgs) } : {};

          // Paksa findUnique -> findFirst dengan schoolId agar id milik sekolah lain tidak bisa diakses.
          if (operation === "findUnique" || operation === "findUniqueOrThrow") {
            const safeWhere = injectSchoolIdToWhere(mutableArgs.where, schoolId);
            const targetModelKey =
              model.charAt(0).toLowerCase() + model.slice(1);
            // Akses dinamis model Prisma untuk pengalihan findUnique -> findFirst dengan schoolId.
            const delegate = (
              rawPrisma as unknown as Record<
                string,
                {
                  findFirst: (a: RecordArgs) => Promise<unknown>;
                  findFirstOrThrow: (a: RecordArgs) => Promise<unknown>;
                }
              >
            )[targetModelKey];
            const safeArgs = { ...mutableArgs, where: safeWhere };
            return operation === "findUniqueOrThrow"
              ? delegate.findFirstOrThrow(safeArgs)
              : delegate.findFirst(safeArgs);
          }

          if (
            operation === "findMany" ||
            operation === "findFirst" ||
            operation === "findFirstOrThrow" ||
            operation === "count" ||
            operation === "aggregate" ||
            operation === "groupBy" ||
            operation === "updateMany" ||
            operation === "deleteMany"
          ) {
            mutableArgs.where = injectSchoolIdToWhere(mutableArgs.where, schoolId);
            return query(mutableArgs);
          }

          if (operation === "update" || operation === "delete") {
            mutableArgs.where = injectSchoolIdToWhere(mutableArgs.where, schoolId);
            return query(mutableArgs);
          }

          if (
            operation === "create" ||
            operation === "createMany" ||
            operation === "createManyAndReturn"
          ) {
            mutableArgs.data = injectSchoolIdToData(mutableArgs.data, schoolId);
            return query(mutableArgs);
          }

          if (operation === "upsert") {
            mutableArgs.where = injectSchoolIdToWhere(mutableArgs.where, schoolId);
            mutableArgs.create = injectSchoolIdToData(mutableArgs.create, schoolId);
            mutableArgs.update = injectSchoolIdToData(mutableArgs.update, schoolId);
            return query(mutableArgs);
          }

          return query(mutableArgs);
        },
      },
    },
  });
}

export type TenantDb = ReturnType<typeof createTenantClient>;

export const db = {
  /** Mengembalikan klien Prisma yang terkunci pada satu `schoolId`. */
  forTenant(schoolId: string): TenantDb {
    return createTenantClient(schoolId);
  },
};

/** Mengambil profil pengguna aplikasi lewat `authUserId` Supabase yang terverifikasi. */
export async function findUserProfileByAuthId(authUserId: string) {
  return rawPrisma.user.findUnique({
    where: { authUserId },
    select: {
      id: true,
      schoolId: true,
      authUserId: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  });
}

/** Mengambil profil pengguna aplikasi lewat email (case-insensitive) untuk login Google OAuth invite-only. */
export async function findUserProfileByEmail(email: string) {
  return rawPrisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: {
      id: true,
      schoolId: true,
      authUserId: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  });
}

/** Memperbarui `auth_user_id` pada tabel `users` saat akun tertaut pertama kali lewat OAuth. */
export async function linkUserAuthIdById(userId: string, authUserId: string) {
  const validUserId = uuidSchema.parse(userId);
  return rawPrisma.user.update({
    where: { id: validUserId },
    data: { authUserId },
    select: { id: true, authUserId: true },
  });
}

/** Mengambil pengguna aktif berdasarkan role di suatu sekolah. */
export async function findSchoolUserByRole(schoolId: string, role: UserRole) {
  const validSchoolId = uuidSchema.parse(schoolId);
  return rawPrisma.user.findFirst({
    where: { schoolId: validSchoolId, role, isActive: true },
    select: { id: true, name: true, email: true, role: true },
  });
}

/** Mengambil status langganan dan feature flags sekolah dari server. */
export async function getSchoolAccessInfo(schoolId: string): Promise<{
  id: string;
  name: string;
  slug: string;
  subscriptionStatus: SubscriptionStatus;
  maxStudents: number;
  featureFlags: FeatureFlags;
} | null> {
  const validSchoolId = uuidSchema.parse(schoolId);
  const school = await rawPrisma.school.findUnique({
    where: { id: validSchoolId },
    select: {
      id: true,
      name: true,
      slug: true,
      subscriptionStatus: true,
      maxStudents: true,
      featureFlags: true,
    },
  });

  if (!school) return null;

  const parsedFlags = featureFlagsSchema.parse(
    school.featureFlags && typeof school.featureFlags === "object"
      ? school.featureFlags
      : {}
  );

  return {
    id: school.id,
    name: school.name,
    slug: school.slug,
    subscriptionStatus: school.subscriptionStatus,
    maxStudents: school.maxStudents,
    featureFlags: parsedFlags,
  };
}

/** Lookup sekolah berdasarkan slug (dipakai oleh resolver/pengujian server). */
export async function getSchoolBySlug(slug: string) {
  return rawPrisma.school.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      subscriptionStatus: true,
      maxStudents: true,
      featureFlags: true,
    },
  });
}

/** Mengecek apakah suatu feature flag aktif untuk sekolah tertentu (`CLAUDE.md` 3.4). */
export async function isFeatureEnabled(
  schoolId: string,
  flag: FeatureFlagName
): Promise<boolean> {
  const school = await getSchoolAccessInfo(schoolId);
  if (!school) return false;
  return Boolean(school.featureFlags[flag]);
}

/**
 * Mencari transaksi payment gateway berdasarkan kunci eksternal unik (`provider`, `mode`, `externalId`).
 * `school_id` berasal dari database, bukan payload webhook (`CLAUDE.md` 3.6).
 */
export async function findPaymentTransactionByExternalId(
  provider: string,
  mode: IntegrationMode,
  externalId: string
) {
  return rawPrisma.paymentTransaction.findUnique({
    where: {
      provider_mode_externalId: {
        provider,
        mode,
        externalId,
      },
    },
    select: {
      id: true,
      schoolId: true,
      invoiceId: true,
      amount: true,
      status: true,
    },
  });
}

export interface ApplyWebhookPaymentInput {
  transactionId: string;
  schoolId: string;
  invoiceId: string;
  provider: string;
  mode: IntegrationMode;
  status: Exclude<PaymentTxStatus, "pending">;
  amount: number;
  paidAt: Date;
  rawPayload: Record<string, unknown>;
}

/**
 * Memproses perubahan transaksi payment gateway dan tagihan dalam satu `prisma.$transaction`
 * secara idempoten (`CLAUDE.md` 3.5 & `DATABASE.md` 4.3).
 */
export async function applyPaymentWebhookTransaction(
  input: ApplyWebhookPaymentInput
): Promise<{
  idempotentReplay: boolean;
  status: Exclude<PaymentTxStatus, "pending">;
}> {
  const validSchoolId = uuidSchema.parse(input.schoolId);

  return rawPrisma.$transaction(async (tx) => {
    const updatedTx = await tx.paymentTransaction.updateMany({
      where: {
        id: input.transactionId,
        schoolId: validSchoolId,
        status: "pending",
      },
      data: {
        status: input.status,
        paidAt: input.status === "paid" ? input.paidAt : null,
        rawPayload: input.rawPayload as Prisma.InputJsonValue,
      },
    });

    if (updatedTx.count === 0) {
      const current = await tx.paymentTransaction.findFirstOrThrow({
        where: { id: input.transactionId, schoolId: validSchoolId },
        select: { status: true },
      });
      return {
        idempotentReplay: true,
        status:
          current.status === "paid" ||
          current.status === "failed" ||
          current.status === "expired"
            ? current.status
            : input.status,
      };
    }

    if (input.status === "paid") {
      const invoice = await tx.invoice.findFirstOrThrow({
        where: { id: input.invoiceId, schoolId: validSchoolId },
        select: { id: true, amount: true, paidAmount: true, status: true },
      });

      if (invoice.status === "void") {
        throw new Error("Invoice berstatus void tidak dapat menerima pembayaran.");
      }
      if (invoice.status === "paid") {
        return {
          idempotentReplay: true,
          status: "paid",
        };
      }

      const nextPaidAmount = invoice.paidAmount + input.amount;
      if (nextPaidAmount > invoice.amount) {
        throw new Error("Total pembayaran melebihi nominal tagihan.");
      }

      await tx.payment.create({
        data: {
          schoolId: validSchoolId,
          invoiceId: invoice.id,
          amount: input.amount,
          paymentMethod: "gateway",
          source: "gateway",
          paymentTransactionId: input.transactionId,
          paidAt: input.paidAt,
          recordedBy: null,
          notes: `Pembayaran gateway (${input.provider}/${input.mode})`,
        },
      });

      await tx.invoice.updateMany({
        where: { id: invoice.id, schoolId: validSchoolId },
        data: {
          paidAmount: nextPaidAmount,
          status: nextPaidAmount >= invoice.amount ? "paid" : "partial",
        },
      });
    }

    return {
      idempotentReplay: false,
      status: input.status,
    };
  });
}

/** Mengecek konektivitas database ringan untuk endpoint health check (`/api/health`). */
export async function checkDatabaseHealth(): Promise<boolean> {
  await rawPrisma.$queryRaw`SELECT 1`;
  return true;
}

export { Prisma };
