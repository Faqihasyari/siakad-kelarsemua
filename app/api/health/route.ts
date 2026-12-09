import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/db";
import { isSandboxIntegrationActive } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const integrationMode = isSandboxIntegrationActive()
    ? "sandbox"
    : "production";

  try {
    await checkDatabaseHealth();
    return NextResponse.json(
      {
        ok: true,
        status: "healthy",
        database: "connected",
        integrationMode,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "unhealthy",
        database: "disconnected",
        integrationMode,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
