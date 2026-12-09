import { requirePageRole } from "@/lib/auth";
import { isSandboxIntegrationActive } from "@/lib/env";
import { getBendaharaDashboardData } from "@/lib/finance";
import { BendaharaClient } from "./bendahara-client";

export default async function BendaharaPage() {
  const ctx = await requirePageRole(["treasurer"]);
  const [data, sandboxMode] = await Promise.all([
    getBendaharaDashboardData(ctx.schoolId!),
    Promise.resolve(isSandboxIntegrationActive()),
  ]);

  return (
    <BendaharaClient
      schoolName={ctx.schoolName ?? data.schoolName}
      treasurerName={ctx.name}
      treasurerEmail={ctx.email}
      subscriptionStatus={ctx.subscriptionStatus ?? "trial"}
      sandboxMode={sandboxMode}
      data={data}
    />
  );
}
