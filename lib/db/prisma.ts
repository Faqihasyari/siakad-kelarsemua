import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Klien Prisma mentah tunggal untuk server.
 * Dilarang diimpor di luar `lib/db/`, `lib/super-admin/`, `app/(super-admin)/`, dan `prisma/`
 * (ditegakkan oleh aturan ESLint `no-restricted-imports`).
 */
export const rawPrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = rawPrisma;
}
