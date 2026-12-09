import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, describe, it } from "node:test";
import { ForbiddenError } from "@/lib/auth/tenant";
import { db, featureFlagsSchema } from "@/lib/db";
import { rawPrisma } from "@/lib/db/prisma";
import { setSchoolFeatureFlags } from "@/lib/super-admin";
import {
  dispatchTeacherWaBatchService,
  getClassStudentsProgressService,
  saveAttendanceBatchService,
  saveGradesBatchService,
} from "@/lib/teacher";
import { formatProgressSummaryWaMessage } from "@/lib/teacher/progress";

describe("Integration Test Statistik Perkembangan Siswa & Kirim WA (Supabase)", () => {
  after(async () => {
    await rawPrisma.$disconnect();
  });

  it("mengolah statistik per siswa dari data DB, mengirim rangkuman ke WA Sandbox/wa.me, dan menegakkan isolasi wali kelas & tenant", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);

    const schoolA = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji Progress A ${suffix}`,
        slug: `uji-prog-a-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({
          whatsapp_notification: false,
        }),
      },
    });
    const schoolB = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji Progress B ${suffix}`,
        slug: `uji-prog-b-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({}),
      },
    });

    try {
      const [teacherA, adminTuA, teacherB] = await Promise.all([
        rawPrisma.user.create({
          data: {
            schoolId: schoolA.id,
            authUserId: `prog-t-a-${suffix}`,
            name: "Guru 7A",
            email: `prog-t-a-${suffix}@uji.sch.id`,
            role: "teacher",
            isActive: true,
          },
        }),
        rawPrisma.user.create({
          data: {
            schoolId: schoolA.id,
            authUserId: `prog-tu-a-${suffix}`,
            name: "Admin TU A",
            email: `prog-tu-a-${suffix}@uji.sch.id`,
            role: "school_admin",
            isActive: true,
          },
        }),
        rawPrisma.user.create({
          data: {
            schoolId: schoolB.id,
            authUserId: `prog-t-b-${suffix}`,
            name: "Guru B",
            email: `prog-t-b-${suffix}@uji.sch.id`,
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
            homeroomTeacherId: null,
          },
        }),
        rawPrisma.class.create({
          data: {
            schoolId: schoolB.id,
            academicYearId: yearB.id,
            name: "7B",
            homeroomTeacherId: teacherB.id,
          },
        }),
      ]);

      const [subMath, subScience] = await Promise.all([
        rawPrisma.subject.create({
          data: { schoolId: schoolA.id, name: "Matematika", code: "MTK" },
        }),
        rawPrisma.subject.create({
          data: { schoolId: schoolA.id, name: "IPA", code: "IPA" },
        }),
      ]);

      const [studentA1, studentA2] = await Promise.all([
        rawPrisma.student.create({
          data: {
            schoolId: schoolA.id,
            classId: classA7.id,
            nis: "PA-01",
            fullName: "Nadia Putri",
            parentName: "Bapak Rahmat",
            parentWaNumber: "6281234567890",
            status: "active",
          },
        }),
        rawPrisma.student.create({
          data: {
            schoolId: schoolA.id,
            classId: classA7.id,
            nis: "PA-02",
            fullName: "Rizky Tanpa WA",
            parentWaNumber: null,
            status: "active",
          },
        }),
      ]);

      // 1. Isi absensi & nilai riil untuk kelas 7A
      await saveAttendanceBatchService(schoolA.id, teacherA.id, "teacher", {
        classId: classA7.id,
        date: "2026-12-01",
        records: [
          { studentId: studentA1.id, status: "present" },
          { studentId: studentA2.id, status: "absent" },
        ],
      });
      await saveAttendanceBatchService(schoolA.id, teacherA.id, "teacher", {
        classId: classA7.id,
        date: "2026-12-02",
        records: [
          { studentId: studentA1.id, status: "present" },
          { studentId: studentA2.id, status: "present" },
        ],
      });

      await saveGradesBatchService(schoolA.id, teacherA.id, "teacher", {
        classId: classA7.id,
        subjectId: subMath.id,
        assessmentType: "quiz",
        title: "UH Aljabar",
        maxScore: 100,
        semester: 1,
        assessedAt: "2026-12-03",
        records: [
          { studentId: studentA1.id, score: 92 },
          { studentId: studentA2.id, score: 78 },
        ],
      });
      await saveGradesBatchService(schoolA.id, teacherA.id, "teacher", {
        classId: classA7.id,
        subjectId: subScience.id,
        assessmentType: "exam",
        title: "UTS IPA",
        maxScore: 100,
        semester: 1,
        assessedAt: "2026-12-04",
        records: [
          { studentId: studentA1.id, score: 65 },
          { studentId: studentA2.id, score: 86 },
        ],
      });

      // 2. Hitung statistik perkembangan oleh Guru 7A
      const progress = await getClassStudentsProgressService(
        schoolA.id,
        teacherA.id,
        "teacher",
        {
          classId: classA7.id,
          semester: 1,
          kkmThreshold: 75,
          unggulThreshold: 85,
        }
      );

      assert.equal(progress.students.length, 2);
      const nadia = progress.students.find((s) => s.studentId === studentA1.id)!;
      const rizky = progress.students.find((s) => s.studentId === studentA2.id)!;

      assert.equal(nadia.attendance.attendanceRatePct, 100);
      assert.equal(nadia.attendance.tier, "unggul");
      assert.equal(nadia.counts.unggul, 1);
      assert.equal(nadia.counts.perluDikembangkan, 1);
      assert.ok(nadia.strengths.some((t) => t.includes("Matematika")));
      assert.ok(nadia.developmentAreas.some((t) => t.includes("IPA")));

      assert.equal(rizky.hasValidWa, false);
      assert.equal(rizky.maskedWa, "-");
      assert.equal(rizky.attendance.attendanceRatePct, 50);

      // 3. Kirim rangkuman ke WA Wali (via fallback wa.me saat flag OFF, lalu Gateway Sandbox saat ON)
      const messageA1 = formatProgressSummaryWaMessage({
        summary: nadia,
        className: progress.className,
        academicYearName: progress.academicYearName,
        semester: 1,
        schoolName: progress.schoolName,
      });

      const waMeBatch = await dispatchTeacherWaBatchService(
        schoolA.id,
        teacherA.id,
        "teacher",
        {
          messageType: "grades",
          classId: classA7.id,
          referenceDate: null,
          preferFallbackWaMe: false,
          recipients: [
            { studentId: nadia.studentId, messageBody: messageA1 },
            { studentId: rizky.studentId, messageBody: "Dilewati" },
          ],
        },
        { delayMs: 0 }
      );
      assert.equal(waMeBatch.sentCount, 1);
      assert.equal(waMeBatch.skippedCount, 1);
      assert.equal(waMeBatch.outcomes[0].channel, "wa_me");

      await setSchoolFeatureFlags(schoolA.id, { whatsapp_notification: true });
      const gatewayBatch = await dispatchTeacherWaBatchService(
        schoolA.id,
        teacherA.id,
        "teacher",
        {
          messageType: "grades",
          classId: classA7.id,
          referenceDate: null,
          preferFallbackWaMe: false,
          recipients: [{ studentId: nadia.studentId, messageBody: messageA1 }],
        },
        { delayMs: 0 }
      );
      assert.equal(gatewayBatch.sentCount, 1);
      assert.equal(gatewayBatch.outcomes[0].channel, "gateway");
      assert.equal(gatewayBatch.outcomes[0].status, "sent");

      const logs = await db.forTenant(schoolA.id).waLog.findMany();
      assert.equal(logs.length, 2);

      // 4. Isolasi kelas wali & lintas-tenant + dukungan Admin TU di sekolah sendiri
      await assert.rejects(
        () =>
          getClassStudentsProgressService(schoolA.id, teacherA.id, "teacher", {
            classId: classA8.id,
            semester: "all",
            kkmThreshold: 75,
            unggulThreshold: 85,
          }),
        ForbiddenError
      );

      const adminViewA8 = await getClassStudentsProgressService(
        schoolA.id,
        adminTuA.id,
        "school_admin",
        {
          classId: classA8.id,
          semester: "all",
          kkmThreshold: 75,
          unggulThreshold: 85,
        }
      );
      assert.equal(adminViewA8.classId, classA8.id);

      await assert.rejects(
        () =>
          getClassStudentsProgressService(schoolA.id, adminTuA.id, "school_admin", {
            classId: classB.id,
            semester: "all",
            kkmThreshold: 75,
            unggulThreshold: 85,
          }),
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
