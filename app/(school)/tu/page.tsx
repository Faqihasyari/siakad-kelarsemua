import { requirePageRole } from "@/lib/auth";
import { isSandboxIntegrationActive } from "@/lib/env";
import { getTuWorkspaceData } from "@/lib/tu";
import { TuClient } from "./tu-client";

export default async function AdminTuPage() {
  const ctx = await requirePageRole(["school_admin"]);
  const [workspaceData, sandboxMode] = await Promise.all([
    getTuWorkspaceData(ctx.schoolId!),
    Promise.resolve(isSandboxIntegrationActive()),
  ]);

  return (
    <TuClient
      schoolName={ctx.schoolName ?? "Sekolah Demo"}
      adminName={ctx.name}
      adminEmail={ctx.email}
      subscriptionStatus={ctx.subscriptionStatus ?? "trial"}
      sandboxMode={sandboxMode}
      data={workspaceData}
    />
  );
}
