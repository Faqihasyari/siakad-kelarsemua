import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { db } from "./index";

describe("lib/db tenant isolation (unit & Supabase integration)", () => {
  it("menolak schoolId kosong atau bukan UUID valid", () => {
    assert.throws(() => db.forTenant(""), /schoolId/);
    assert.throws(() => db.forTenant("not-a-uuid"), /schoolId/);
  });

  it("mengisolasi operasi create, findFirst, findUnique, update, dan delete antar Sekolah A dan Sekolah B", async () => {
    if (!process.env.DATABASE_URL) {
      return;
    }

    const { rawPrisma } = await import("./prisma");
    const school1 = await rawPrisma.school.findUnique({
      where: { slug: "smp-harapan-demo" },
      select: { id: true },
    });
    const school2 = await rawPrisma.school.findUnique({
      where: { slug: "sd-tunas-isolasi" },
      select: { id: true },
    });

    if (!school1 || !school2) {
      return;
    }

    const dbSchool1 = db.forTenant(school1.id);
    const dbSchool2 = db.forTenant(school2.id);

    // 1. Uji create: meski input mencoba menyisipkan schoolId Sekolah 2, ekstensi memaksa school1.id
    const uniqueSubjectName = `Uji Isolasi ${Date.now()}`;
    const createdBySchool1 = await dbSchool1.subject.create({
      data: {
        schoolId: school2.id, // simulasi upaya spoofing schoolId dari input
        name: uniqueSubjectName,
        code: "UJI",
      },
    });

    try {
      assert.equal(createdBySchool1.schoolId, school1.id);

      // 2. Uji baca lintas tenant (findUnique & findFirst): Sekolah 2 harus mendapat null
      const crossFindUnique = await dbSchool2.subject.findUnique({
        where: { id: createdBySchool1.id },
      });
      assert.equal(crossFindUnique, null);

      const crossFindFirst = await dbSchool2.subject.findFirst({
        where: { id: createdBySchool1.id, schoolId: school1.id },
      });
      assert.equal(crossFindFirst, null);

      // 3. Uji ubah lintas tenant (updateMany): Sekolah 2 tidak boleh bisa mengubah data Sekolah 1
      const crossUpdate = await dbSchool2.subject.updateMany({
        where: { id: createdBySchool1.id },
        data: { name: "Dibajak Sekolah 2" },
      });
      assert.equal(crossUpdate.count, 0);

      // 4. Uji hapus lintas tenant (deleteMany): Sekolah 2 tidak boleh bisa menghapus data Sekolah 1
      const crossDelete = await dbSchool2.subject.deleteMany({
        where: { id: createdBySchool1.id },
      });
      assert.equal(crossDelete.count, 0);

      // Pastikan data di Sekolah 1 masih utuh
      const stillIntact = await dbSchool1.subject.findFirst({
        where: { id: createdBySchool1.id },
      });
      assert.equal(stillIntact?.name, uniqueSubjectName);
    } finally {
      await dbSchool1.subject.deleteMany({
        where: { id: createdBySchool1.id },
      });
    }
  });
});
