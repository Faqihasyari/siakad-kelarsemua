import { requirePageRole } from "@/lib/auth";
import { isSandboxIntegrationActive } from "@/lib/env";
import {
  listAuditLogsForSuperAdmin,
  listSchoolsForSuperAdmin,
} from "@/lib/super-admin";
import { SuperAdminClient } from "./super-admin-client";

export default async function SuperAdminPage() {
  const ctx = await requirePageRole(["super_admin"]);
  const [schools, auditLogs] = await Promise.all([
    listSchoolsForSuperAdmin(),
    listAuditLogsForSuperAdmin(40),
  ]);

  return (
    <SuperAdminClient
      initialSchools={schools}
      initialAuditLogs={auditLogs}
      adminEmail={ctx.email}
      sandboxMode={isSandboxIntegrationActive()}
    />
  );
}
