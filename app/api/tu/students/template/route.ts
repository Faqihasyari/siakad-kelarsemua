import { NextResponse } from "next/server";
import {
  ForbiddenError,
  SubscriptionBlockedError,
  UnauthorizedError,
  requireSchoolRole,
} from "@/lib/auth";
import { db } from "@/lib/db";
import {
  generateStudentTemplateCsv,
  generateStudentTemplateXlsx,
} from "@/lib/tu/excel-import";

export async function GET(request: Request) {
  try {
    const ctx = await requireSchoolRole(["school_admin"]);
    const tenantDb = db.forTenant(ctx.schoolId);

    const classes = await tenantDb.class.findMany({
      orderBy: [{ academicYear: { isActive: "desc" } }, { name: "asc" }],
      select: { name: true },
    });
    const classNames = classes.map((c) => c.name);

    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format")?.toLowerCase() ?? "xlsx";

    if (format === "csv") {
      const csv = generateStudentTemplateCsv(classNames);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="template-import-siswa.csv"',
        },
      });
    }

    const bytes = await generateStudentTemplateXlsx(classNames);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="template-import-siswa.xlsx"',
      },
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError || err instanceof SubscriptionBlockedError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Gagal membuat file templat import siswa." },
      { status: 500 }
    );
  }
}
