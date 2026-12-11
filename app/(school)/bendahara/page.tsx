import { requirePageRole } from "@/lib/auth";
import { getBendaharaDashboardData } from "@/lib/finance";
import { BendaharaClient } from "./bendahara-client";

export default async function BendaharaPage() {
  const ctx = await requirePageRole(["treasurer"]);
  const data = await getBendaharaDashboardData(ctx.schoolId!);

  return (
    <BendaharaClient
      schoolName={ctx.schoolName ?? data.schoolName}
      treasurerName={ctx.name}
      treasurerEmail={ctx.email}
      subscriptionStatus={ctx.subscriptionStatus ?? "trial"}
      data={data}
    />
  );
}
