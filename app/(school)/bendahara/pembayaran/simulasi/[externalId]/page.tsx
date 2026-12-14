import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth";
import { getSandboxPaymentSimulationDetail } from "@/lib/finance";
import { isPaymentSimulationAllowed } from "@/lib/integrations/payment";
import { SimulasiClient } from "./simulasi-client";

export default async function SandboxPaymentSimulationPage({
  params,
}: {
  params: Promise<{ externalId: string }>;
}) {
  if (!isPaymentSimulationAllowed()) {
    notFound();
  }
  const ctx = await requirePageRole(["treasurer"]);
  const { externalId } = await params;

  const tx = await getSandboxPaymentSimulationDetail(ctx.schoolId!, externalId);

  if (!tx) {
    notFound();
  }

  return (
    <SimulasiClient
      schoolName={ctx.schoolName ?? "Sekolah"}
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
