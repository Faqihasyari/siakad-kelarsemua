import { requirePageRole } from "@/lib/auth";
import { isSandboxIntegrationActive } from "@/lib/env";
import {
  getClassStudentsProgressService,
  getTeacherWorkspaceData,
} from "@/lib/teacher";
import { GuruClient } from "./guru-client";

export default async function GuruPage() {
  const ctx = await requirePageRole(["teacher"]);
  const [data, sandboxMode] = await Promise.all([
    getTeacherWorkspaceData(ctx.schoolId!, ctx.userId, "teacher"),
    Promise.resolve(isSandboxIntegrationActive()),
  ]);

  const firstClassId = data.classes[0]?.id;
  const initialProgress = firstClassId
    ? await getClassStudentsProgressService(ctx.schoolId!, ctx.userId, "teacher", {
        classId: firstClassId,
        semester: "all",
        kkmThreshold: 75,
        unggulThreshold: 85,
      })
    : null;

  return (
    <GuruClient
      schoolName={ctx.schoolName ?? data.schoolName}
      teacherName={ctx.name}
      teacherEmail={ctx.email}
      sandboxMode={sandboxMode}
      data={data}
      initialProgress={initialProgress}
    />
  );
}
