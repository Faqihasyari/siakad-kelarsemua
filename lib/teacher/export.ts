import ExcelJS from "exceljs";
import { type TeacherWorkspaceData } from "./index";
import { ASSESSMENT_LABEL_ID, ATTENDANCE_LABEL_ID } from "./schemas";

/**
 * Mengekspor Rekap Kehadiran & Nilai ke Excel `.xlsx` (`TASKS.md` 5.2 & 6.2).
 */
export async function generateTeacherExportXlsx(params: {
  type: "attendance" | "grades";
  data: TeacherWorkspaceData;
  classId?: string;
}): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const classMap = new Map(params.data.classes.map((c) => [c.id, c.name]));
  const studentMap = new Map(params.data.students.map((s) => [s.id, s]));

  if (params.type === "attendance") {
    const sheet = workbook.addWorksheet("Rekap Absensi");
    sheet.columns = [
      { header: "Tanggal", key: "date", width: 14 },
      { header: "NIS", key: "nis", width: 14 },
      { header: "Nama Siswa", key: "studentName", width: 28 },
      { header: "Kelas", key: "className", width: 12 },
      { header: "Status", key: "status", width: 22 },
      { header: "Catatan", key: "notes", width: 28 },
    ];
    sheet.getRow(1).font = { bold: true };

    const rows = params.classId
      ? params.data.attendances.filter((a) => a.classId === params.classId)
      : params.data.attendances;

    for (const att of rows) {
      const student = studentMap.get(att.studentId);
      sheet.addRow({
        date: att.date,
        nis: student?.nis ?? "-",
        studentName: student?.fullName ?? "-",
        className: classMap.get(att.classId) ?? "-",
        status: ATTENDANCE_LABEL_ID[att.status],
        notes: att.notes ?? "-",
      });
    }
  } else {
    const sheet = workbook.addWorksheet("Rekap Nilai");
    sheet.columns = [
      { header: "Tanggal", key: "assessedAt", width: 14 },
      { header: "Semester", key: "semester", width: 10 },
      { header: "Kelas", key: "className", width: 12 },
      { header: "NIS", key: "nis", width: 14 },
      { header: "Nama Siswa", key: "studentName", width: 26 },
      { header: "Mata Pelajaran", key: "subject", width: 20 },
      { header: "Jenis", key: "type", width: 14 },
      { header: "Judul", key: "title", width: 24 },
      { header: "Nilai", key: "score", width: 12 },
      { header: "Maks", key: "maxScore", width: 10 },
    ];
    sheet.getRow(1).font = { bold: true };

    const rows = params.classId
      ? params.data.grades.filter((g) => g.classId === params.classId)
      : params.data.grades;

    for (const g of rows) {
      sheet.addRow({
        assessedAt: g.assessedAt,
        semester: g.semester,
        className: classMap.get(g.classId) ?? "-",
        nis: g.studentNis,
        studentName: g.studentName,
        subject: g.subjectName,
        type: ASSESSMENT_LABEL_ID[g.assessmentType],
        title: g.title,
        score: g.score,
        maxScore: g.maxScore,
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

/**
 * Mengekspor Rekap Kehadiran / Nilai format CSV UTF-8 dengan BOM.
 */
export function generateTeacherExportCsv(params: {
  type: "attendance" | "grades";
  data: TeacherWorkspaceData;
  classId?: string;
}): string {
  const escape = (val: string | number) => {
    const s = String(val);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const classMap = new Map(params.data.classes.map((c) => [c.id, c.name]));
  const studentMap = new Map(params.data.students.map((s) => [s.id, s]));

  if (params.type === "attendance") {
    const lines = ["Tanggal,NIS,Nama Siswa,Kelas,Status,Catatan"];
    const rows = params.classId
      ? params.data.attendances.filter((a) => a.classId === params.classId)
      : params.data.attendances;

    for (const att of rows) {
      const student = studentMap.get(att.studentId);
      lines.push(
        [
          att.date,
          escape(student?.nis ?? "-"),
          escape(student?.fullName ?? "-"),
          escape(classMap.get(att.classId) ?? "-"),
          escape(ATTENDANCE_LABEL_ID[att.status]),
          escape(att.notes ?? "-"),
        ].join(",")
      );
    }
    return `\uFEFF${lines.join("\r\n")}\r\n`;
  }

  const lines = [
    "Tanggal,Semester,Kelas,NIS,Nama Siswa,Mapel,Jenis,Judul,Nilai,Maks",
  ];
  const rows = params.classId
    ? params.data.grades.filter((g) => g.classId === params.classId)
    : params.data.grades;

  for (const g of rows) {
    lines.push(
      [
        g.assessedAt,
        g.semester,
        escape(classMap.get(g.classId) ?? "-"),
        escape(g.studentNis),
        escape(g.studentName),
        escape(g.subjectName),
        escape(ASSESSMENT_LABEL_ID[g.assessmentType]),
        escape(g.title),
        g.score,
        g.maxScore,
      ].join(",")
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
