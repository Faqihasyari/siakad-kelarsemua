import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, describe, it } from "node:test";
import { db, featureFlagsSchema } from "@/lib/db";
import { rawPrisma } from "@/lib/db/prisma";
import {
  createInvoicePaymentLinkForSchool,
  generateInvoicesForSchool,
  recordManualPaymentService,
  upsertFeeTypeForSchool,
  voidInvoiceService,
} from "@/lib/finance";
import {
  getSandboxWebhookSecret,
  signMockPaymentWebhook,
} from "@/lib/integrations/payment";
import { handlePaymentWebhookPost } from "@/lib/integrations/payment/webhook-handler";

describe("Integration Test Keuangan Bendahara & Isolasi Multi-Tenant (Supabase)", () => {
  after(async () => {
    await rawPrisma.$disconnect();
  });

  it("menjamin idempotensi generate tagihan, cicilan->lunas atomik, void, webhook sandbox idempoten, dan isolasi lintas sekolah", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);

    const schoolA = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji Keuangan A ${suffix}`,
        slug: `uji-keu-a-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({
          online_payment_gateway: true,
        }),
      },
    });

    const schoolB = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji Keuangan B ${suffix}`,
        slug: `uji-keu-b-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({
          online_payment_gateway: true,
        }),
      },
    });

    try {
      const [treasurerA, treasurerB] = await Promise.all([
        rawPrisma.user.create({
          data: {
            schoolId: schoolA.id,
            authUserId: `keu-auth-a-${suffix}`,
            name: "Bendahara Uji A",
            email: `bendahara-a-${suffix}@uji.sch.id`,
            role: "treasurer",
            isActive: true,
          },
        }),
        rawPrisma.user.create({
          data: {
            schoolId: schoolB.id,
            authUserId: `keu-auth-b-${suffix}`,
            name: "Bendahara Uji B",
            email: `bendahara-b-${suffix}@uji.sch.id`,
            role: "treasurer",
            isActive: true,
          },
        }),
      ]);

      const [yearA, yearB] = await Promise.all([
        rawPrisma.academicYear.create({
          data: { schoolId: schoolA.id, name: "2026/2027", isActive: true },
        }),
        rawPrisma.academicYear.create({
          data: { schoolId: schoolB.id, name: "2026/2027", isActive: true },
        }),
      ]);

      const [classA, classB] = await Promise.all([
        rawPrisma.class.create({
          data: { schoolId: schoolA.id, academicYearId: yearA.id, name: "7A" },
        }),
        rawPrisma.class.create({
          data: { schoolId: schoolB.id, academicYearId: yearB.id, name: "7B" },
        }),
      ]);

      const [studentA1, studentA2, studentB1] = await Promise.all([
        rawPrisma.student.create({
          data: {
            schoolId: schoolA.id,
            classId: classA.id,
            nis: "KA-01",
            fullName: "Siswa A Satu",
            status: "active",
          },
        }),
        rawPrisma.student.create({
          data: {
            schoolId: schoolA.id,
            classId: classA.id,
            nis: "KA-02",
            fullName: "Siswa A Dua",
            status: "active",
          },
        }),
        rawPrisma.student.create({
          data: {
            schoolId: schoolB.id,
            classId: classB.id,
            nis: "KB-01",
            fullName: "Siswa B Satu",
            status: "active",
          },
        }),
      ]);

      // 1. Jenis biaya & Generate tagihan massal 2x (harus idempoten)
      const sppA = await upsertFeeTypeForSchool(schoolA.id, {
        name: "SPP Bulanan",
        defaultAmount: 350000,
        billingCycle: "monthly",
      });
      const sppB = await upsertFeeTypeForSchool(schoolB.id, {
        name: "SPP Bulanan B",
        defaultAmount: 400000,
        billingCycle: "monthly",
      });

      const gen1 = await generateInvoicesForSchool(schoolA.id, {
        feeTypeId: sppA.id,
        scope: "all",
        periodMonth: "2026-12",
      });
      assert.equal(gen1.createdCount, 2);
      assert.equal(gen1.skippedDuplicateCount, 0);

      const gen2 = await generateInvoicesForSchool(schoolA.id, {
        feeTypeId: sppA.id,
        scope: "all",
        periodMonth: "2026-12",
      });
      assert.equal(gen2.createdCount, 0);
      assert.equal(gen2.skippedDuplicateCount, 2);

      const genB = await generateInvoicesForSchool(schoolB.id, {
        feeTypeId: sppB.id,
        scope: "all",
        periodMonth: "2026-12",
      });
      assert.equal(genB.createdCount, 1);

      const invoicesA = await db.forTenant(schoolA.id).invoice.findMany({
        orderBy: { student: { nis: "asc" } },
      });
      assert.equal(invoicesA.length, 2);
      const invA1 = invoicesA.find((i) => i.studentId === studentA1.id)!;
      const invA2 = invoicesA.find((i) => i.studentId === studentA2.id)!;

      const invB1 = (
        await db.forTenant(schoolB.id).invoice.findMany()
      ).find((i) => i.studentId === studentB1.id)!;

      // 2. Cicilan -> Lunas dalam transaksi atomik + tolak overpayment
      const pay1 = await recordManualPaymentService(schoolA.id, treasurerA.id, {
        invoiceId: invA1.id,
        amount: 150000,
        paymentMethod: "cash",
        notes: "Cicilan tahap 1",
      });
      assert.equal(pay1.nextStatus, "partial");
      assert.equal(pay1.nextPaidAmount, 150000);

      await assert.rejects(
        () =>
          recordManualPaymentService(schoolA.id, treasurerA.id, {
            invoiceId: invA1.id,
            amount: 250000,
            paymentMethod: "transfer",
          }),
        /melebihi sisa tagihan/
      );

      const pay2 = await recordManualPaymentService(schoolA.id, treasurerA.id, {
        invoiceId: invA1.id,
        amount: 200000,
        paymentMethod: "transfer",
        notes: "Pelunasan",
      });
      assert.equal(pay2.nextStatus, "paid");
      assert.equal(pay2.nextPaidAmount, 350000);

      // 3. Void tagihan kedua & pastikan tagihan void tidak bisa dibayar
      const voided = await voidInvoiceService(schoolA.id, {
        invoiceId: invA2.id,
      });
      assert.equal(voided.status, "void");

      await assert.rejects(
        () =>
          recordManualPaymentService(schoolA.id, treasurerA.id, {
            invoiceId: invA2.id,
            amount: 50000,
            paymentMethod: "cash",
          }),
        /Void/
      );

      // 4. Alur Payment Gateway Sandbox + Webhook HTTP handler (signature + idempotensi)
      const bukuFeeA = await upsertFeeTypeForSchool(schoolA.id, {
        name: "Uang Buku",
        defaultAmount: 250000,
        billingCycle: "one_time",
      });
      await generateInvoicesForSchool(schoolA.id, {
        feeTypeId: bukuFeeA.id,
        scope: "class",
        classId: classA.id,
      });
      const bukuInvA1 = (
        await db.forTenant(schoolA.id).invoice.findFirst({
          where: { studentId: studentA1.id, feeTypeId: bukuFeeA.id },
        })
      )!;

      const payLink = await createInvoicePaymentLinkForSchool(
        schoolA.id,
        treasurerA.id,
        { invoiceId: bukuInvA1.id }
      );
      assert.ok(payLink.paymentUrl?.includes(payLink.externalId));

      const rawBody = JSON.stringify({
        externalId: payLink.externalId,
        status: "paid",
        amount: 250000,
        paidAt: new Date().toISOString(),
      });

      // Signature tidak valid -> 401
      const badReq = new Request("http://localhost:3000/api/webhooks/payment", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-webhook-signature": "invalid-signature",
        },
        body: rawBody,
      });
      const badRes = await handlePaymentWebhookPost(badReq);
      assert.equal(badRes.status, 401);

      // Signature valid dikirim 2x -> hanya 1 pembayaran tercatat
      const validSig = signMockPaymentWebhook(
        rawBody,
        getSandboxWebhookSecret()
      );
      const okReq1 = new Request("http://localhost:3000/api/webhooks/payment", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-webhook-signature": validSig,
        },
        body: rawBody,
      });
      const okRes1 = await handlePaymentWebhookPost(okReq1);
      assert.equal(okRes1.status, 200);
      const okJson1 = (await okRes1.json()) as {
        idempotentReplay: boolean;
        status: string;
      };
      assert.equal(okJson1.idempotentReplay, false);
      assert.equal(okJson1.status, "paid");

      const okReq2 = new Request("http://localhost:3000/api/webhooks/payment", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-webhook-signature": validSig,
        },
        body: rawBody,
      });
      const okRes2 = await handlePaymentWebhookPost(okReq2);
      assert.equal(okRes2.status, 200);
      const okJson2 = (await okRes2.json()) as { idempotentReplay: boolean };
      assert.equal(okJson2.idempotentReplay, true);

      const gatewayPayments = await db
        .forTenant(schoolA.id)
        .payment.findMany({ where: { invoiceId: bukuInvA1.id } });
      assert.equal(gatewayPayments.length, 1);

      // 5. Isolasi Lintas Tenant: Bendahara A tidak bisa akses/ubah/bayar tagihan Sekolah B
      const crossRead = await db
        .forTenant(schoolA.id)
        .invoice.findFirst({ where: { id: invB1.id } });
      assert.equal(crossRead, null);

      await assert.rejects(
        () =>
          recordManualPaymentService(schoolA.id, treasurerA.id, {
            invoiceId: invB1.id,
            amount: 100000,
            paymentMethod: "cash",
          }),
        /tidak ditemukan/
      );

      await assert.rejects(
        () => voidInvoiceService(schoolA.id, { invoiceId: invB1.id }),
        /tidak ditemukan/
      );

      await assert.rejects(
        () =>
          createInvoicePaymentLinkForSchool(schoolA.id, treasurerA.id, {
            invoiceId: invB1.id,
          }),
        /tidak ditemukan/
      );

      // Pastikan Sekolah B tidak terdampak
      const invBStillUnpaid = await db
        .forTenant(schoolB.id)
        .invoice.findFirst({ where: { id: invB1.id } });
      assert.equal(invBStillUnpaid?.status, "unpaid");
      assert.equal(invBStillUnpaid?.paidAmount, 0);
      assert.ok(treasurerB.id);
    } finally {
      await rawPrisma.payment.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.paymentTransaction.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.invoice.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.feeType.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.student.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.class.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.academicYear.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.user.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.school.deleteMany({
        where: { id: { in: [schoolA.id, schoolB.id] } },
      });
    }
  });
});
