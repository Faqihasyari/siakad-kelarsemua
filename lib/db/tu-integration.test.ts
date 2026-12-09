import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, describe, it } from "node:test";
import { db, featureFlagsSchema } from "@/lib/db";
import { rawPrisma } from "@/lib/db/prisma";
import {
  activateAcademicYearForSchool,
  commitStudentImportRowsForSchool,
  createAcademicYearForSchool,
  deleteClassForSchool,
  deleteStudentForSchool,
  previewStudentImportFileForSchool,
  promoteStudentsForSchool,
  upsertClassForSchool,
  upsertStudentForSchool,
  upsertSubjectForSchool,
} from "@/lib/tu";
import { generateStudentTemplateCsv } from "@/lib/tu/excel-import";

describe("Integration Test Admin TU & Isolasi Multi-Tenant (Supabase)", () => {
  after(async () => {
    await rawPrisma.$disconnect();
  });

  it("mengizinkan CRUD master data + import batch + kenaikan kelas di Sekolah A, memblokir kuota, dan menolak akses lintas Sekolah B", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const schoolA = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji TU A ${suffix}`,
        slug: `uji-tu-a-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 3,
        featureFlags: featureFlagsSchema.parse({}),
      },
    });

    const schoolB = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji TU B ${suffix}`,
        slug: `uji-tu-b-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({}),
      },
    });

    try {
      // 1. Setup Tahun Ajaran (hanya 1 aktif) dan Kelas untuk Sekolah A & Sekolah B
      const yearA1 = await createAcademicYearForSchool(schoolA.id, {
        name: "2025/2026",
        isActive: true,
      });
      const yearA2 = await createAcademicYearForSchool(schoolA.id, {
        name: "2026/2027",
        isActive: true,
      });

      const activeYearsA = await db
        .forTenant(schoolA.id)
        .academicYear.findMany({ where: { isActive: true } });
      assert.equal(activeYearsA.length, 1);
      assert.equal(activeYearsA[0].id, yearA2.id);

      await activateAcademicYearForSchool(schoolA.id, yearA1.id);
      const activeYearsAAfter = await db
        .forTenant(schoolA.id)
        .academicYear.findMany({ where: { isActive: true } });
      assert.equal(activeYearsAAfter.length, 1);
      assert.equal(activeYearsAAfter[0].id, yearA1.id);

      const classA7 = await upsertClassForSchool(schoolA.id, {
        academicYearId: yearA1.id,
        name: "7A",
      });
      const classA8 = await upsertClassForSchool(schoolA.id, {
        academicYearId: yearA2.id,
        name: "8A",
      });

      await upsertSubjectForSchool(schoolA.id, {
        name: "Bahasa Indonesia",
        code: "BIND",
      });

      const yearB = await createAcademicYearForSchool(schoolB.id, {
        name: "2025/2026",
        isActive: true,
      });
      const classB = await upsertClassForSchool(schoolB.id, {
        academicYearId: yearB.id,
        name: "7A",
      });
      const studentB = await upsertStudentForSchool(schoolB.id, {
        nis: "B-001",
        fullName: "Siswa Sekolah B",
        classId: classB.id,
        parentName: "Wali B",
        parentWaNumber: "081999888777",
        status: "active",
      });

      // 2. Uji Import CSV batch ke Sekolah A (2 siswa -> total 2/3 kuota)
      const csvText = generateStudentTemplateCsv(["7A", "7A"]);
      const csvBuf = new TextEncoder().encode(csvText).buffer as ArrayBuffer;
      const preview = await previewStudentImportFileForSchool(
        schoolA.id,
        "batch.csv",
        csvBuf
      );
      assert.equal(preview.validCount, 2);

      const committed = await commitStudentImportRowsForSchool(
        schoolA.id,
        preview.rows.map((r) => ({
          rowNumber: r.rowNumber,
          nis: r.nis,
          fullName: r.fullName,
          className: r.className,
          parentName: r.parentName,
          parentWaNumber: r.rawWaNumber,
        }))
      );
      assert.equal(committed.insertedCount, 2);

      // 3. Tambah 1 siswa satuan dengan WA valid (total 3/3 kuota) lalu tolak siswa ke-4
      const studentA3 = await upsertStudentForSchool(schoolA.id, {
        nis: "A-003",
        fullName: "Siswa Ketiga A",
        classId: classA7.id,
        parentName: "Wali A3",
        parentWaNumber: "+62 812-1111-2222",
        status: "active",
      });

      const savedA3 = await db
        .forTenant(schoolA.id)
        .student.findFirst({ where: { id: studentA3.id } });
      assert.equal(savedA3?.parentWaNumber, "6281211112222");

      await assert.rejects(
        () =>
          upsertStudentForSchool(schoolA.id, {
            nis: "A-004",
            fullName: "Melebihi Kuota",
            classId: classA7.id,
            status: "active",
          }),
        /Kuota siswa aktif penuh/
      );

      // 4. Uji kenaikan kelas massal di Sekolah A (7A -> 8A)
      const promoted = await promoteStudentsForSchool(schoolA.id, {
        sourceClassId: classA7.id,
        targetClassId: classA8.id,
        studentIds: [studentA3.id],
        mode: "promote",
      });
      assert.equal(promoted.updatedCount, 1);

      const movedA3 = await db
        .forTenant(schoolA.id)
        .student.findFirst({ where: { id: studentA3.id } });
      assert.equal(movedA3?.classId, classA8.id);

      // 5. Pastikan Sekolah A tidak bisa membaca, mengubah, atau menghapus data Sekolah B
      const crossRead = await db
        .forTenant(schoolA.id)
        .student.findFirst({ where: { id: studentB.id } });
      assert.equal(crossRead, null);

      await assert.rejects(
        () =>
          upsertStudentForSchool(schoolA.id, {
            id: studentB.id,
            nis: "B-HACK",
            fullName: "Cross Tenant Edit",
            classId: classA7.id,
            status: "active",
          }),
        /tidak ditemukan/
      );

      await assert.rejects(
        () => deleteStudentForSchool(schoolA.id, studentB.id),
        /tidak ditemukan/
      );

      await assert.rejects(
        () => deleteClassForSchool(schoolA.id, classB.id),
        /tidak ditemukan/
      );
    } finally {
      await rawPrisma.student.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.class.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.subject.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.academicYear.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.school.deleteMany({
        where: { id: { in: [schoolA.id, schoolB.id] } },
      });
    }
  });
});
