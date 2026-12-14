import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import { ForbiddenError, type TenantContext } from "@/lib/auth/tenant";
import { generateTeacherExportCsv, generateTeacherExportXlsx } from "./export";
import { ensureTeacherModuleContext, type TeacherWorkspaceData } from "./index";
import {
  formatAttendanceWaMessage,
  formatGradesWaMessage,
  prepareWaRecipientsPreview,
  saveAttendanceBatchSchema,
  saveGradesBatchSchema,
} from "./schemas";

function makeContext(role: TenantContext["role"]): TenantContext {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    authUserId: "00000000-0000-4000-8000-000000000002",
    name: `Pengguna ${role}`,
    email: `${role}@sekolah-demo.id`,
    role,
    schoolId:
      role === "super_admin" ? null : "00000000-0000-4000-8000-000000000010",
    schoolName: role === "super_admin" ? null : "SMP Demo",
    subscriptionStatus: role === "super_admin" ? null : "active",
  };
}

describe("Unit Test Panel Guru (Zod, Template WA, Duplicate Check, RBAC, Ekspor)", () => {
  it("memvalidasi skema Zod absensi dan nilai (tolak skor < 0, > 100, dan semester != 1|2)", () => {
    const validAtt = saveAttendanceBatchSchema.safeParse({
      classId: "11111111-1111-4111-8111-111111111111",
      date: "2026-12-06",
      records: [
        {
          studentId: "22222222-2222-4222-8222-222222222222",
          status: "sick",
          notes: "Demam ringan",
        },
      ],
    });
    assert.equal(validAtt.success, true);

    assert.equal(
      saveGradesBatchSchema.safeParse({
        classId: "11111111-1111-4111-8111-111111111111",
        subjectId: "33333333-3333-4333-8333-333333333333",
        assessmentType: "quiz",
        title: "Ulangan Bab 1",
        maxScore: 100,
        semester: 1,
        assessedAt: "2026-12-06",
        records: [
          {
            studentId: "22222222-2222-4222-8222-222222222222",
            score: -5,
          },
        ],
      }).success,
      false,
      "Skor < 0 harus ditolak"
    );

    assert.equal(
      saveGradesBatchSchema.safeParse({
        classId: "11111111-1111-4111-8111-111111111111",
        subjectId: "33333333-3333-4333-8333-333333333333",
        assessmentType: "exam",
        title: "UAS",
        maxScore: 100,
        semester: 1,
        assessedAt: "2026-12-06",
        records: [
          {
            studentId: "22222222-2222-4222-8222-222222222222",
            score: 105,
          },
        ],
      }).success,
      false,
      "Skor > 100 harus ditolak"
    );

    assert.equal(
      saveGradesBatchSchema.safeParse({
        classId: "11111111-1111-4111-8111-111111111111",
        subjectId: "33333333-3333-4333-8333-333333333333",
        assessmentType: "assignment",
        title: "Tugas 1",
        maxScore: 100,
        semester: 3,
        assessedAt: "2026-12-06",
        records: [
          {
            studentId: "22222222-2222-4222-8222-222222222222",
            score: 88,
          },
        ],
      }).success,
      false,
      "Semester selain 1 atau 2 harus ditolak"
    );
  });

  it("membentuk template WA absensi & nilai, menyaring nomor tidak valid, dan mendeteksi duplikat", () => {
    const attMsg = formatAttendanceWaMessage({
      parentName: "Ibu Siti",
      studentName: "Ahmad Fauzan",
      className: "7A",
      dateStr: "2026-12-06",
      status: "sick",
      notes: "Surat dokter menyusul",
      schoolName: "SMP Harapan Nusantara",
    });
    assert.ok(attMsg.includes("Ahmad Fauzan"));
    assert.ok(attMsg.includes("Sakit"));
    assert.ok(attMsg.includes("Surat dokter menyusul"));

    const gradeMsg = formatGradesWaMessage({
      parentName: "Bapak Budi",
      studentName: "Nadia Putri",
      className: "7A",
      periodLabel: "Semester 1",
      items: [
        {
          subjectName: "Matematika",
          title: "Ulangan Bab 2",
          assessmentType: "quiz",
          score: 92,
          maxScore: 100,
        },
      ],
      schoolName: "SMP Harapan Nusantara",
    });
    assert.ok(gradeMsg.includes("Matematika"));
    assert.ok(gradeMsg.includes("92/100"));

    const prepared = prepareWaRecipientsPreview({
      students: [
        {
          id: "s1",
          fullName: "Siswa WA Valid & Duplikat",
          parentWaNumber: "081234567890",
          isAbsentOrNotPresent: true,
          messageBody: attMsg,
        },
        {
          id: "s2",
          fullName: "Siswa Tanpa WA",
          parentWaNumber: null,
          isAbsentOrNotPresent: true,
          messageBody: attMsg,
        },
        {
          id: "s3",
          fullName: "Siswa Siap Kirim",
          parentWaNumber: "+62 813-9999-1111",
          isAbsentOrNotPresent: true,
          messageBody: attMsg,
        },
      ],
      duplicateStudentIds: new Set(["s1"]),
      preferNonPresentDefault: true,
    });

    assert.equal(prepared[0].hasValidWa, true);
    assert.equal(prepared[0].maskedWa, "6281****7890");
    assert.equal(prepared[0].duplicateWarning, true);
    assert.equal(prepared[0].defaultSelected, false);

    assert.equal(prepared[1].hasValidWa, false);
    assert.equal(prepared[1].maskedWa, "-");
    assert.equal(prepared[1].defaultSelected, false);

    assert.equal(prepared[2].hasValidWa, true);
    assert.equal(prepared[2].duplicateWarning, false);
    assert.equal(prepared[2].defaultSelected, true);
  });

  it("menegakkan RBAC panel guru (hanya teacher dan school_admin yang diizinkan)", () => {
    for (const blocked of ["super_admin", "treasurer"] as const) {
      assert.throws(
        () => ensureTeacherModuleContext(makeContext(blocked)),
        ForbiddenError,
        `Role ${blocked} harus ditolak dari modul guru`
      );
    }

    assert.equal(
      ensureTeacherModuleContext(makeContext("teacher")).role,
      "teacher"
    );
    assert.equal(
      ensureTeacherModuleContext(makeContext("school_admin")).role,
      "school_admin"
    );
  });

  it("menghasilkan ekspor rekap absensi dan nilai ke .xlsx dan .csv", async () => {
    const sample: TeacherWorkspaceData = {
      schoolName: "SMP Demo",
      whatsappGatewayEnabled: false,
      todayDate: "2026-12-06",
      classes: [
        {
          id: "c1",
          name: "7A",
          academicYearId: "ay1",
          academicYearName: "2026/2027",
          academicYearActive: true,
          studentCount: 1,
        },
      ],
      students: [
        {
          id: "s1",
          nis: "2026001",
          fullName: "Ahmad Fauzan",
          classId: "c1",
          parentName: "Ibu Siti",
          hasValidWa: true,
          maskedWa: "6281****7890",
        },
      ],
      subjects: [{ id: "sub1", name: "Matematika", code: "MTK" }],
      attendances: [
        {
          id: "att1",
          studentId: "s1",
          classId: "c1",
          date: "2026-12-06",
          status: "present",
          notes: null,
        },
      ],
      grades: [
        {
          id: "g1",
          studentId: "s1",
          studentName: "Ahmad Fauzan",
          studentNis: "2026001",
          classId: "c1",
          subjectId: "sub1",
          subjectName: "Matematika",
          assessmentType: "quiz",
          title: "Ulangan 1",
          score: 90,
          maxScore: 100,
          semester: 1,
          assessedAt: "2026-12-06",
          notes: null,
        },
      ],
      waLogs: [],
    };

    const xlsxAtt = await generateTeacherExportXlsx({
      type: "attendance",
      data: sample,
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      xlsxAtt.buffer.slice(
        xlsxAtt.byteOffset,
        xlsxAtt.byteOffset + xlsxAtt.byteLength
      ) as ArrayBuffer
    );
    assert.equal(wb.worksheets[0].name, "Rekap Absensi");

    const csvGrades = generateTeacherExportCsv({
      type: "grades",
      data: sample,
    });
    assert.ok(csvGrades.includes("Matematika"));
    assert.ok(csvGrades.includes("Ahmad Fauzan"));

    // Sanitasi formula injection pada ekspor nilai/absensi guru
    sample.grades[0].title = "=HYPERLINK(\"http://evil.example\")";
    sample.attendances[0].notes = "+1+1";
    const sanitizedCsv = generateTeacherExportCsv({ type: "grades", data: sample });
    assert.ok(sanitizedCsv.includes("'=HYPERLINK"));
    const sanitizedXlsx = await generateTeacherExportXlsx({
      type: "attendance",
      data: sample,
    });
    const wbAtt = new ExcelJS.Workbook();
    await wbAtt.xlsx.load(
      sanitizedXlsx.buffer.slice(
        sanitizedXlsx.byteOffset,
        sanitizedXlsx.byteOffset + sanitizedXlsx.byteLength
      ) as ArrayBuffer
    );
    assert.equal(wbAtt.worksheets[0].getRow(2).getCell(6).value, "'+1+1");
  });
});
