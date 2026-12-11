import { requirePageRole } from "@/lib/auth";
import { getTuWorkspaceData } from "@/lib/tu";
import { TuClient } from "./tu-client";

export default async function AdminTuPage() {
  const ctx = await requirePageRole(["school_admin"]);
  const workspaceData = await getTuWorkspaceData(ctx.schoolId!);

  return (
    <TuClient
      schoolName={ctx.schoolName ?? "Sekolah"}
      adminName={ctx.name}
      adminEmail={ctx.email}
      subscriptionStatus={ctx.subscriptionStatus ?? "trial"}
      data={workspaceData}
    />
  );
}
