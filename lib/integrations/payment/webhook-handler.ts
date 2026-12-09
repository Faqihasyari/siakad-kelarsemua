import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { processPaymentWebhook } from "@/lib/integrations/payment";

/**
 * Handler bersama untuk menerima & memverifikasi webhook Payment Gateway secara idempoten.
 * `school_id` diambil dari `payment_transactions` di DB, tidak pernah dari payload.
 */
export async function handlePaymentWebhookPost(request: Request) {
  try {
    const rawBody = await request.text();
    const signature =
      request.headers.get("x-webhook-signature") ??
      request.headers.get("x-mock-signature") ??
      request.headers.get("x-signature") ??
      null;

    const result = await processPaymentWebhook({
      rawBody,
      signature,
    });

    return NextResponse.json(
      {
        ok: true,
        idempotentReplay: result.idempotentReplay,
        transactionId: result.transactionId,
        invoiceId: result.invoiceId,
        status: result.status,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof ZodError || err instanceof SyntaxError) {
      return NextResponse.json(
        { ok: false, error: "Payload webhook tidak valid." },
        { status: 400 }
      );
    }
    const message =
      err instanceof Error ? err.message : "Gagal memproses webhook pembayaran.";
    const status = message.toLowerCase().includes("signature")
      ? 401
      : message.toLowerCase().includes("terblokir") ||
          message.toLowerCase().includes("tidak aktif")
        ? 403
        : 400;

    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
