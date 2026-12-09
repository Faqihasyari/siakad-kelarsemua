import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth";
import { isSandboxIntegrationActive } from "@/lib/env";
import { getSandboxPaymentSimulationDetail } from "@/lib/finance";
import { SimulasiClient } from "./simulasi-client";

export default async function SandboxPaymentSimulationPage({
  params,
}: {
  params: Promise<{ externalId: string }>;
}) {
  const ctx = await requirePageRole(["treasurer"]);
  const { externalId } = await params;

  const [tx, sandboxMode] = await Promise.all([
    getSandboxPaymentSimulationDetail(ctx.schoolId!, externalId),
    Promise.resolve(isSandboxIntegrationActive()),
  ]);

  if (!tx) {
    notFound();
  }

  return (
    <SimulasiClient
      schoolName={ctx.schoolName ?? "Sekolah Demo"}
      sandboxMode={sandboxMode}
      tx={{
        id: tx.id,
        externalId: tx.externalId,
        provider: tx.provider,
        mode: tx.mode,
        amount: tx.amount,
        status: tx.status,
        expiresAt: tx.expiresAt?.toISOString() ?? null,
        paidAt: tx.paidAt?.toISOString() ?? null,
        invoice: {
          id: tx.invoice.id,
          invoiceNumber: tx.invoice.invoiceNumber,
          amount: tx.invoice.amount,
          paidAmount: tx.invoice.paidAmount,
          status: tx.invoice.status,
          feeTypeName: tx.invoice.feeType.name,
          studentName: tx.invoice.student.fullName,
          studentNis: tx.invoice.student.nis,
          className: tx.invoice.student.class.name,
        },
      }}
    />
  );
}
