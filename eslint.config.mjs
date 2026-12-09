import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  {
    files: ["**/*.ts", "**/*.tsx"],
    ignores: [
      "lib/db/**",
      "lib/super-admin/**",
      "app/(super-admin)/**",
      "prisma/**",
    ],
    rules: {
      // CLAUDE.md 3.1: Dilarang mengimpor prisma mentah di luar lib/db/ dan modul super-admin/.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@prisma/client",
              importNames: ["PrismaClient"],
              message:
                "Gunakan helper tenant dari @/lib/db (db.forTenant(schoolId)), bukan PrismaClient mentah.",
            },
          ],
          patterns: [
            {
              group: ["@/lib/db/prisma", "**/lib/db/prisma"],
              message:
                "Akses tabel operasional wajib melalui db.forTenant(schoolId) di @/lib/db.",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
