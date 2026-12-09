import { NextResponse } from "next/server";
import {
  ForbiddenError,
  SubscriptionBlockedError,
  UnauthorizedError,
  requireSchoolRole,
} from "@/lib/auth";
import { getBendaharaDashboardData } from "@/lib/finance";
import {
  generateFinanceReportCsv,
  generateFinanceReportXlsx,
} from "@/lib/finance/export";

export async function GET(request: Request) {
  try {
    const ctx = await requireSchoolRole(["treasurer", "school_admin"]);
    const data = await getBendaharaDashboardData(ctx.schoolId);

    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format")?.toLowerCase() ?? "xlsx";

    if (format === "csv") {
      const csv = generateFinanceReportCsv(data);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="laporan-keuangan-spp.csv"',
        },
      });
    }

    const bytes = await generateFinanceReportXlsx(data);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="laporan-keuangan-spp.xlsx"',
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
      { error: "Gagal membuat file laporan keuangan." },
      { status: 500 }
    );
  }
}
