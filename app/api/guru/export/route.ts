import { NextResponse } from "next/server";
import {
  ForbiddenError,
  SubscriptionBlockedError,
  UnauthorizedError,
  requireSchoolRole,
} from "@/lib/auth";
import { getTeacherWorkspaceData } from "@/lib/teacher";
import {
  generateTeacherExportCsv,
  generateTeacherExportXlsx,
} from "@/lib/teacher/export";

export async function GET(request: Request) {
  try {
    const ctx = await requireSchoolRole(["teacher", "school_admin"]);
    const data = await getTeacherWorkspaceData(
      ctx.schoolId,
      ctx.userId,
      ctx.role as "teacher" | "school_admin"
    );

    const { searchParams } = new URL(request.url);
    const type =
      searchParams.get("type")?.toLowerCase() === "grades"
        ? "grades"
        : "attendance";
    const format = searchParams.get("format")?.toLowerCase() ?? "xlsx";
    const classId = searchParams.get("classId") || undefined;

    if (classId && !data.classes.some((c) => c.id === classId)) {
      return NextResponse.json(
        { error: "Kelas tidak ditemukan atau bukan kelas wali Anda." },
        { status: 403 }
      );
    }

    const baseName = type === "grades" ? "rekap-nilai" : "rekap-absensi";

    if (format === "csv") {
      const csv = generateTeacherExportCsv({ type, data, classId });
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.csv"`,
        },
      });
    }

    const bytes = await generateTeacherExportXlsx({ type, data, classId });
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
      },
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (
      err instanceof ForbiddenError ||
      err instanceof SubscriptionBlockedError
    ) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Gagal membuat file ekspor guru." },
      { status: 500 }
    );
  }
}
