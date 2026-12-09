import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeStudentProgressSummary,
  formatProgressSummaryWaMessage,
  progressFilterSchema,
} from "./progress";

describe("Unit Test Statistik & Rangkuman Perkembangan Siswa", () => {
  it("memvalidasi progressFilterSchema dan menolak batas Unggul < KKM", () => {
    const valid = progressFilterSchema.parse({
      classId: "11111111-1111-4111-8111-111111111111",
      semester: 1,
      kkmThreshold: 75,
      unggulThreshold: 85,
    });
    assert.equal(valid.semester, 1);
    assert.equal(valid.kkmThreshold, 75);

    const invalidRange = progressFilterSchema.safeParse({
      classId: "11111111-1111-4111-8111-111111111111",
      semester: "all",
      kkmThreshold: 85,
      unggulThreshold: 75,
    });
    assert.equal(invalidRange.success, false);
  });

  it("menghitung statistik kehadiran, normalisasi nilai per mapel, kategori Unggul/Tuntas/Perlu Dikembangkan, dan narasi", () => {
    const summary = computeStudentProgressSummary({
      student: {
        id: "s1",
        nis: "2026001",
        fullName: "Ahmad Fauzan",
        parentName: "Ibu Siti Aminah",
        parentWaNumber: "081234567890",
      },
      attendances: [
        ...Array.from({ length: 19 }, () => ({
          studentId: "s1",
          status: "present" as const,
        })),
        { studentId: "s1", status: "sick" as const },
      ],
      grades: [
        // Matematika: 45/50 (90.0) & 93/100 (93.0) => avg 91.5 => Unggul
        {
          studentId: "s1",
          subjectId: "sub-mtk",
          subjectName: "Matematika",
          subjectCode: "MTK",
          score: 45,
          maxScore: 50,
          assessedAt: "2026-12-01",
        },
        {
          studentId: "s1",
          subjectId: "sub-mtk",
          subjectName: "Matematika",
          subjectCode: "MTK",
          score: 93,
          maxScore: 100,
          assessedAt: "2026-12-05",
        },
        // Bahasa Indonesia: 80/100 => Tuntas
        {
          studentId: "s1",
          subjectId: "sub-ind",
          subjectName: "Bahasa Indonesia",
          subjectCode: "BIND",
          score: 80,
          maxScore: 100,
          assessedAt: "2026-12-03",
        },
        // IPA: 68/100 => Perlu Dikembangkan (< 75)
        {
          studentId: "s1",
          subjectId: "sub-ipa",
          subjectName: "IPA",
          subjectCode: "IPA",
          score: 68,
          maxScore: 100,
          assessedAt: "2026-12-04",
        },
      ],
      kkmThreshold: 75,
      unggulThreshold: 85,
    });

    assert.equal(summary.hasValidWa, true);
    assert.equal(summary.maskedWa, "6281****7890");
    assert.equal(summary.attendance.totalDays, 20);
    assert.equal(summary.attendance.attendanceRatePct, 95);
    assert.equal(summary.attendance.tier, "unggul");

    const mtk = summary.subjects.find((s) => s.subjectName === "Matematika")!;
    const ind = summary.subjects.find(
      (s) => s.subjectName === "Bahasa Indonesia"
    )!;
    const ipa = summary.subjects.find((s) => s.subjectName === "IPA")!;

    assert.equal(mtk.averageScore, 91.5);
    assert.equal(mtk.tier, "unggul");
    assert.equal(ind.tier, "tuntas");
    assert.equal(ipa.tier, "perlu_dikembangkan");

    assert.equal(summary.counts.unggul, 1);
    assert.equal(summary.counts.tuntas, 1);
    assert.equal(summary.counts.perluDikembangkan, 1);
    assert.equal(summary.overallAverage, 79.8);

    assert.ok(summary.strengths.some((s) => s.includes("Matematika")));
    assert.ok(summary.strengths.some((s) => s.includes("95%")));
    assert.ok(summary.developmentAreas.some((s) => s.includes("IPA")));

    const waText = formatProgressSummaryWaMessage({
      summary,
      className: "7A",
      academicYearName: "2026/2027",
      semester: 1,
      schoolName: "SMP Harapan Nusantara (Demo)",
    });

    assert.ok(waText.includes("Ahmad Fauzan"));
    assert.ok(waText.includes("Matematika: 91,5 (Unggul)"));
    assert.ok(waText.includes("IPA: 68,0 (Perlu Dikembangkan)"));
    assert.ok(waText.includes("Keunggulan:"));
    assert.ok(waText.includes("Area Perlu Dikembangkan:"));
  });

  it("menangani siswa tanpa data nilai/absensi dengan aman tanpa narasi palsu", () => {
    const emptySummary = computeStudentProgressSummary({
      student: {
        id: "s2",
        nis: "2026002",
        fullName: "Siswa Baru",
        parentName: null,
        parentWaNumber: null,
      },
      attendances: [],
      grades: [],
      kkmThreshold: 75,
      unggulThreshold: 85,
    });

    assert.equal(emptySummary.hasAnyData, false);
    assert.equal(emptySummary.hasValidWa, false);
    assert.equal(emptySummary.maskedWa, "-");
    assert.equal(emptySummary.overallAverage, null);
    assert.ok(emptySummary.strengths[0].includes("Belum ada data"));
  });
});
