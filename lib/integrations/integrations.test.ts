import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  db,
  featureFlagsSchema,
  findSchoolUserByRole,
  getSchoolBySlug,
} from "@/lib/db";
import { setSchoolFeatureFlags } from "@/lib/super-admin";
import {
  MockPaymentGateway,
  processPaymentWebhook,
  signMockPaymentWebhook,
} from "./payment";
import { dispatchWaNotification, MockWhatsAppGateway } from "./whatsapp";

describe("Integrations Supabase Integration Tests (Payment Webhook Idempotency & wa_logs)", () => {
  it("memproses webhook pembayaran sandbox secara idempoten dan mencatat wa_logs terisolasi", async () => {
    if (!process.env.DATABASE_URL) {
      return;
    }

    const school = await getSchoolBySlug("smp-harapan-demo");
    if (!school) return;

    const tenantDb = db.forTenant(school.id);
    const student = await tenantDb.student.findFirst({
      where: { nis: "20260701" },
      select: { id: true, fullName: true },
    });
    const feeType = await tenantDb.feeType.findFirst({
      select: { id: true },
    });
    const treasurer = await findSchoolUserByRole(school.id, "treasurer");
    if (!student || !feeType || !treasurer) return;

    const originalFlags = featureFlagsSchema.parse(
      school.featureFlags && typeof school.featureFlags === "object"
        ? school.featureFlags
        : {}
    );
    const secret = "test-webhook-secret-123";
    const gateway = new MockPaymentGateway({
      appUrl: "http://localhost:3000",
      webhookSecret: secret,
    });

    const uniqueTag = Date.now();
    const invoice = await tenantDb.invoice.create({
      data: {
        schoolId: school.id,
        studentId: student.id,
        feeTypeId: feeType.id,
        invoiceNumber: `INV-TEST-${uniqueTag}`,
        amount: 350000,
        paidAmount: 0,
        status: "unpaid",
      },
    });

    const link = await gateway.createPaymentLink({
      schoolId: school.id,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      amount: invoice.amount,
      studentName: student.fullName,
      description: "Uji Idempotensi Webhook",
    });

    const paymentTx = await tenantDb.paymentTransaction.create({
      data: {
        schoolId: school.id,
        invoiceId: invoice.id,
        provider: link.provider,
        mode: link.mode,
        externalId: link.externalId,
        amount: invoice.amount,
        status: "pending",
        paymentUrl: link.paymentUrl,
        expiresAt: link.expiresAt,
        createdBy: treasurer.id,
      },
    });

    const waLogIds: string[] = [];

    try {
      await setSchoolFeatureFlags(school.id, {
        whatsapp_notification: true,
        online_payment_gateway: true,
      });

      const rawBody = JSON.stringify({
        externalId: link.externalId,
        status: "paid",
        amount: invoice.amount,
      });
      const signature = signMockPaymentWebhook(rawBody, secret);

      // Panggilan webhook ke-1: harus memproses pembayaran dan menandai invoice Lunas
      const firstRun = await processPaymentWebhook(
        { rawBody, signature },
        gateway
      );
      assert.equal(firstRun.idempotentReplay, false);
      assert.equal(firstRun.status, "paid");
      assert.equal(firstRun.schoolId, school.id);

      // Panggilan webhook ke-2 (duplikat): harus idempoten tanpa double payment
      const secondRun = await processPaymentWebhook(
        { rawBody, signature },
        gateway
      );
      assert.equal(secondRun.idempotentReplay, true);
      assert.equal(secondRun.status, "paid");

      const updatedInvoice = await tenantDb.invoice.findFirstOrThrow({
        where: { id: invoice.id },
      });
      assert.equal(updatedInvoice.paidAmount, 350000);
      assert.equal(updatedInvoice.status, "paid");

      const paymentRows = await tenantDb.payment.findMany({
        where: { invoiceId: invoice.id },
      });
      assert.equal(paymentRows.length, 1);
      assert.equal(paymentRows[0].source, "gateway");

      // Uji pencatatan wa_logs jalur gateway sandbox dan jalur fallback wa.me
      const waGatewayRes = await dispatchWaNotification(
        {
          schoolId: school.id,
          studentId: student.id,
          sentByUserId: treasurer.id,
          recipientNumber: "0812-3456-7801",
          messageType: "attendance",
          messageBody: "Uji pesan absensi sandbox",
        },
        new MockWhatsAppGateway()
      );
      assert.equal(waGatewayRes.channel, "gateway");
      assert.equal(waGatewayRes.mode, "sandbox");
      assert.equal(waGatewayRes.status, "sent");
      waLogIds.push(waGatewayRes.waLogId);

      const waMeRes = await dispatchWaNotification(
        {
          schoolId: school.id,
          studentId: student.id,
          sentByUserId: treasurer.id,
          recipientNumber: "+62 812-3456-7801",
          messageType: "grades",
          messageBody: "Uji pesan nilai fallback wa.me",
          preferFallbackWaMe: true,
        },
        new MockWhatsAppGateway()
      );
      assert.equal(waMeRes.channel, "wa_me");
      assert.equal(waMeRes.status, "link_generated");
      assert.ok(waMeRes.waMeUrl?.startsWith("https://wa.me/6281234567801?text="));
      waLogIds.push(waMeRes.waLogId);
    } finally {
      if (waLogIds.length > 0) {
        await tenantDb.waLog.deleteMany({ where: { id: { in: waLogIds } } });
      }
      await tenantDb.payment.deleteMany({ where: { invoiceId: invoice.id } });
      await tenantDb.paymentTransaction.deleteMany({
        where: { id: paymentTx.id },
      });
      await tenantDb.invoice.deleteMany({ where: { id: invoice.id } });
      await setSchoolFeatureFlags(school.id, originalFlags);
    }
  });
});
