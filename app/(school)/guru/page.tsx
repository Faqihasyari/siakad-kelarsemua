import { requirePageRole } from "@/lib/auth";
import {
  getClassStudentsProgressService,
  getTeacherWorkspaceData,
} from "@/lib/teacher";
import { GuruClient } from "./guru-client";

export default async function GuruPage() {
  const ctx = await requirePageRole(["teacher"]);
  const data = await getTeacherWorkspaceData(ctx.schoolId!, ctx.userId, "teacher");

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
      data={data}
      initialProgress={initialProgress}
    />
  );
}
