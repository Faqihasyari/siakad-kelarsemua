import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, describe, it } from "node:test";
import { ForbiddenError } from "@/lib/auth/tenant";
import { db, featureFlagsSchema } from "@/lib/db";
import { rawPrisma } from "@/lib/db/prisma";
import { setSchoolFeatureFlags } from "@/lib/super-admin";
import {
  dispatchTeacherWaBatchService,
  markWaLogManualSentService,
  saveAttendanceBatchService,
  saveGradesBatchService,
} from "@/lib/teacher";

describe("Integration Test Panel Guru, WA Gateway & Isolasi Multi-Tenant (Supabase)", () => {
  after(async () => {
    await rawPrisma.$disconnect();
  });

  it("menguji absensi idempoten, nilai 0-100, WA Gateway sandbox + wa.me fallback + wa_logs, serta isolasi kelas wali & lintas sekolah", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);

    const schoolA = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji Guru A ${suffix}`,
        slug: `uji-guru-a-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({
          whatsapp_notification: false,
        }),
      },
    });

    const schoolB = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji Guru B ${suffix}`,
        slug: `uji-guru-b-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({
          whatsapp_notification: true,
        }),
      },
    });

    try {
      const [teacherA, teacherAOther, teacherB] = await Promise.all([
        rawPrisma.user.create({
          data: {
            schoolId: schoolA.id,
            authUserId: `guru-auth-a-${suffix}`,
            name: "Guru Wali 7A",
            email: `guru-a-${suffix}@uji.sch.id`,
            role: "teacher",
            isActive: true,
          },
        }),
        rawPrisma.user.create({
          data: {
            schoolId: schoolA.id,
            authUserId: `guru-auth-a2-${suffix}`,
            name: "Guru Wali 7B",
            email: `guru-a2-${suffix}@uji.sch.id`,
            role: "teacher",
            isActive: true,
          },
        }),
        rawPrisma.user.create({
          data: {
            schoolId: schoolB.id,
            authUserId: `guru-auth-b-${suffix}`,
            name: "Guru Sekolah B",
            email: `guru-b-${suffix}@uji.sch.id`,
            role: "teacher",
            isActive: true,
          },
        }),
      ]);

      const [yearA, yearB] = await Promise.all([
        rawPrisma.academicYear.create({
          data: { schoolId: schoolA.id, name: "2026/2027", isActive: true },
        }),
        rawPrisma.academicYear.create({
          data: { schoolId: schoolB.id, name: "2026/2027", isActive: true },
        }),
      ]);

      const [classA7, classA8, classB] = await Promise.all([
        rawPrisma.class.create({
          data: {
            schoolId: schoolA.id,
            academicYearId: yearA.id,
            name: "7A",
            homeroomTeacherId: teacherA.id,
          },
        }),
        rawPrisma.class.create({
          data: {
            schoolId: schoolA.id,
            academicYearId: yearA.id,
            name: "8A",
            homeroomTeacherId: teacherAOther.id,
          },
        }),
        rawPrisma.class.create({
          data: {
            schoolId: schoolB.id,
            academicYearId: yearB.id,
            name: "7A-B",
            homeroomTeacherId: teacherB.id,
          },
        }),
      ]);

      const [subjectA, subjectB] = await Promise.all([
        rawPrisma.subject.create({
          data: { schoolId: schoolA.id, name: "Matematika", code: "MTK" },
        }),
        rawPrisma.subject.create({
          data: { schoolId: schoolB.id, name: "IPA", code: "IPA" },
        }),
      ]);

      const [studentA1, studentA2, studentB1] = await Promise.all([
        rawPrisma.student.create({
          data: {
            schoolId: schoolA.id,
            classId: classA7.id,
            nis: "GA-01",
            fullName: "Siswa Valid WA",
            parentName: "Ibu A1",
            parentWaNumber: "6281234567890",
            status: "active",
          },
        }),
        rawPrisma.student.create({
          data: {
            schoolId: schoolA.id,
            classId: classA7.id,
            nis: "GA-02",
            fullName: "Siswa Tanpa WA",
            parentName: "Bapak A2",
            parentWaNumber: null,
            status: "active",
          },
        }),
        rawPrisma.student.create({
          data: {
            schoolId: schoolB.id,
            classId: classB.id,
            nis: "GB-01",
            fullName: "Siswa Sekolah B",
            parentName: "Wali B",
            parentWaNumber: "6281999888777",
            status: "active",
          },
        }),
      ]);

      // 1. Absensi idempoten di tanggal yang sama (simpan 2x tanpa baris ganda)
      const attDate = "2026-12-06";
      await saveAttendanceBatchService(schoolA.id, teacherA.id, "teacher", {
        classId: classA7.id,
        date: attDate,
        records: [
          { studentId: studentA1.id, status: "present", notes: null },
          { studentId: studentA2.id, status: "absent", notes: "Tanpa kabar" },
        ],
      });

      await saveAttendanceBatchService(schoolA.id, teacherA.id, "teacher", {
        classId: classA7.id,
        date: attDate,
        records: [
          { studentId: studentA1.id, status: "sick", notes: "Flu" },
          { studentId: studentA2.id, status: "absent", notes: "Tanpa kabar" },
        ],
      });

      const savedAttendances = await db
        .forTenant(schoolA.id)
        .attendance.findMany({ where: { classId: classA7.id } });
      assert.equal(
        savedAttendances.length,
        2,
        "Update absensi di tanggal sama tidak boleh membuat baris ganda"
      );
      const updatedA1 = savedAttendances.find((a) => a.studentId === studentA1.id);
      assert.equal(updatedA1?.status, "sick");

      // 2. Simpan & perbarui nilai siswa (0-100)
      await saveGradesBatchService(schoolA.id, teacherA.id, "teacher", {
        classId: classA7.id,
        subjectId: subjectA.id,
        assessmentType: "quiz",
        title: "Ulangan Harian 1",
        maxScore: 100,
        semester: 1,
        assessedAt: attDate,
        records: [
          { studentId: studentA1.id, score: 85, notes: "Bagus" },
          { studentId: studentA2.id, score: 92, notes: null },
        ],
      });

      const savedGrades = await db
        .forTenant(schoolA.id)
        .grade.findMany({ where: { classId: classA7.id } });
      assert.equal(savedGrades.length, 2);

      // 3A. Kirim WA saat flag whatsapp_notification OFF -> otomatis pakai fallback wa.me + tandai manual_sent
      const waFallbackRes = await dispatchTeacherWaBatchService(
        schoolA.id,
        teacherA.id,
        "teacher",
        {
          messageType: "attendance",
          classId: classA7.id,
          referenceDate: attDate,
          preferFallbackWaMe: false,
          recipients: [
            { studentId: studentA1.id, messageBody: "Laporan absensi ananda A1." },
            { studentId: studentA2.id, messageBody: "Laporan absensi ananda A2." },
          ],
        },
        { delayMs: 0 }
      );
      assert.equal(waFallbackRes.sentCount, 1);
      assert.equal(waFallbackRes.skippedCount, 1);
      const fallbackOutcome = waFallbackRes.outcomes[0];
      assert.equal(fallbackOutcome.channel, "wa_me");
      assert.equal(fallbackOutcome.status, "link_generated");
      assert.ok(fallbackOutcome.waMeUrl?.startsWith("https://wa.me/6281234567890"));
      assert.ok(fallbackOutcome.waLogId);

      const marked = await markWaLogManualSentService(
        schoolA.id,
        teacherA.id,
        "teacher",
        fallbackOutcome.waLogId!
      );
      assert.equal(marked.status, "manual_sent");

      // 3B. Aktifkan flag whatsapp_notification -> kirim lewat WA Gateway mode sandbox
      await setSchoolFeatureFlags(schoolA.id, { whatsapp_notification: true });
      const waGatewayRes = await dispatchTeacherWaBatchService(
        schoolA.id,
        teacherA.id,
        "teacher",
        {
          messageType: "grades",
          classId: classA7.id,
          referenceDate: null,
          preferFallbackWaMe: false,
          recipients: [
            { studentId: studentA1.id, messageBody: "Laporan nilai Matematika: 85/100." },
          ],
        },
        { delayMs: 0 }
      );
      assert.equal(waGatewayRes.sentCount, 1);
      assert.equal(waGatewayRes.outcomes[0].channel, "gateway");
      assert.equal(waGatewayRes.outcomes[0].status, "sent");

      const logsA = await db
        .forTenant(schoolA.id)
        .waLog.findMany({ orderBy: { createdAt: "asc" } });
      assert.equal(logsA.length, 2);

      // 4. Isolasi Kelas Wali & Lintas Tenant
      await assert.rejects(
        () =>
          saveAttendanceBatchService(schoolA.id, teacherA.id, "teacher", {
            classId: classA8.id,
            date: attDate,
            records: [{ studentId: studentA1.id, status: "present" }],
          }),
        ForbiddenError,
        "Guru 7A tidak boleh mengakses kelas 8A yang bukan kelas walinya"
      );

      await assert.rejects(
        () =>
          saveAttendanceBatchService(schoolA.id, teacherA.id, "teacher", {
            classId: classB.id,
            date: attDate,
            records: [{ studentId: studentB1.id, status: "present" }],
          }),
        /tidak ditemukan/
      );

      await assert.rejects(
        () =>
          saveGradesBatchService(schoolA.id, teacherA.id, "teacher", {
            classId: classB.id,
            subjectId: subjectB.id,
            assessmentType: "quiz",
            title: "Cross Tenant",
            maxScore: 100,
            semester: 1,
            assessedAt: attDate,
            records: [{ studentId: studentB1.id, score: 10 }],
          }),
        /tidak ditemukan/
      );

      const waB = await dispatchTeacherWaBatchService(
        schoolB.id,
        teacherB.id,
        "teacher",
        {
          messageType: "attendance",
          classId: classB.id,
          referenceDate: attDate,
          preferFallbackWaMe: true,
          recipients: [
            { studentId: studentB1.id, messageBody: "Laporan siswa Sekolah B" },
          ],
        },
        { delayMs: 0 }
      );
      const waLogIdB = waB.outcomes[0].waLogId!;

      // Guru A tidak boleh melihat atau mengubah wa_logs Sekolah B
      const crossLogRead = await db
        .forTenant(schoolA.id)
        .waLog.findFirst({ where: { id: waLogIdB } });
      assert.equal(crossLogRead, null);

      await assert.rejects(
        () =>
          markWaLogManualSentService(
            schoolA.id,
            teacherA.id,
            "teacher",
            waLogIdB
          ),
        /tidak ditemukan/
      );
    } finally {
      await rawPrisma.waLog.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.grade.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.attendance.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.student.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.subject.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.class.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.academicYear.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.user.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.school.deleteMany({
        where: { id: { in: [schoolA.id, schoolB.id] } },
      });
    }
  });
});
