import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, describe, it } from "node:test";
import { GET as getHealthRoute } from "@/app/api/health/route";
import {
  ForbiddenError,
  SubscriptionBlockedError,
  resolveTenantContext,
} from "@/lib/auth/tenant";
import { db, featureFlagsSchema, getSchoolAccessInfo } from "@/lib/db";
import { rawPrisma } from "@/lib/db/prisma";
import {
  createInvoicePaymentLinkForSchool,
  recordManualPaymentService,
  voidInvoiceService,
} from "@/lib/finance";
import {
  getSandboxWebhookSecret,
  signMockPaymentWebhook,
} from "@/lib/integrations/payment";
import { handlePaymentWebhookPost } from "@/lib/integrations/payment/webhook-handler";
import { dispatchWaNotification } from "@/lib/integrations/whatsapp";
import {
  saveAttendanceBatchService,
  saveGradesBatchService,
} from "@/lib/teacher";

describe("Audit Keamanan Final: Lintas-Tenant, Blokir Suspended/Expired, dan Health Check (Fase 7)", () => {
  after(async () => {
    await rawPrisma.$disconnect();
  });

  it("endpoint GET /api/health melaporkan koneksi database sehat dan mode sandbox", async () => {
    const res = await getHealthRoute();
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      ok: boolean;
      status: string;
      database: string;
      integrationMode: string;
    };
    assert.equal(body.ok, true);
    assert.equal(body.status, "healthy");
    assert.equal(body.database, "connected");
    assert.equal(body.integrationMode, "sandbox");
  });

  it("memblokir sekolah suspended dan expired di sesi, kirim WA, dan webhook pembayaran", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const school = await rawPrisma.school.create({
      data: {
        name: `Sekolah Uji Blokir ${suffix}`,
        slug: `uji-blokir-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({
          whatsapp_notification: true,
          online_payment_gateway: true,
        }),
      },
    });

    try {
      const user = await rawPrisma.user.create({
        data: {
          schoolId: school.id,
          authUserId: `blokir-auth-${suffix}`,
          name: "Staf Uji Blokir",
          email: `staf-blokir-${suffix}@uji.sch.id`,
          role: "treasurer",
          isActive: true,
        },
      });

      const year = await rawPrisma.academicYear.create({
        data: { schoolId: school.id, name: "2026/2027", isActive: true },
      });
      const cls = await rawPrisma.class.create({
        data: { schoolId: school.id, academicYearId: year.id, name: "7A" },
      });
      const student = await rawPrisma.student.create({
        data: {
          schoolId: school.id,
          classId: cls.id,
          nis: `BLK-${suffix}`,
          fullName: "Siswa Uji Blokir",
          parentWaNumber: "6281234567890",
          status: "active",
        },
      });
      const fee = await rawPrisma.feeType.create({
        data: {
          schoolId: school.id,
          name: "SPP Uji Blokir",
          defaultAmount: 300000,
          billingCycle: "monthly",
        },
      });
      const invoice = await rawPrisma.invoice.create({
        data: {
          schoolId: school.id,
          studentId: student.id,
          feeTypeId: fee.id,
          invoiceNumber: `INV-BLK-${suffix}`,
          amount: 300000,
          paidAmount: 0,
          status: "unpaid",
        },
      });

      const link = await createInvoicePaymentLinkForSchool(school.id, user.id, {
        invoiceId: invoice.id,
      });

      for (const blockedStatus of ["suspended", "expired"] as const) {
        await rawPrisma.school.update({
          where: { id: school.id },
          data: { subscriptionStatus: blockedStatus },
        });

        // 1. Sesi pengguna sekolah terblokir
        await assert.rejects(
          () =>
            resolveTenantContext({
              getAuthUserId: async () => user.authUserId,
              findProfileByAuthId: async () => user,
              getSchoolById: getSchoolAccessInfo,
            }),
          (err: unknown) =>
            err instanceof SubscriptionBlockedError &&
            err.subscriptionStatus === blockedStatus
        );

        // 2. Pengiriman WA (gateway maupun fallback) terblokir
        await assert.rejects(
          () =>
            dispatchWaNotification({
              schoolId: school.id,
              studentId: student.id,
              messageType: "attendance",
              recipientNumber: "6281234567890",
              messageBody: "Pesan tidak boleh terkirim saat sekolah diblokir.",
              sentByUserId: user.id,
            }),
          SubscriptionBlockedError
        );

        // 3. Webhook Payment Gateway ditolak HTTP 403 saat sekolah terblokir
        const rawBody = JSON.stringify({
          externalId: link.externalId,
          status: "paid",
          amount: 300000,
        });
        const sig = signMockPaymentWebhook(rawBody, getSandboxWebhookSecret());
        const res = await handlePaymentWebhookPost(
          new Request("http://localhost:3000/api/webhooks/payment", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-webhook-signature": sig,
            },
            body: rawBody,
          })
        );
        assert.equal(res.status, 403);
      }

      const invoiceStillUnpaid = await rawPrisma.invoice.findUniqueOrThrow({
        where: { id: invoice.id },
        select: { status: true, paidAmount: true },
      });
      assert.equal(invoiceStillUnpaid.status, "unpaid");
      assert.equal(invoiceStillUnpaid.paidAmount, 0);
    } finally {
      await rawPrisma.waLog.deleteMany({ where: { schoolId: school.id } });
      await rawPrisma.payment.deleteMany({ where: { schoolId: school.id } });
      await rawPrisma.paymentTransaction.deleteMany({
        where: { schoolId: school.id },
      });
      await rawPrisma.invoice.deleteMany({ where: { schoolId: school.id } });
      await rawPrisma.feeType.deleteMany({ where: { schoolId: school.id } });
      await rawPrisma.student.deleteMany({ where: { schoolId: school.id } });
      await rawPrisma.class.deleteMany({ where: { schoolId: school.id } });
      await rawPrisma.academicYear.deleteMany({ where: { schoolId: school.id } });
      await rawPrisma.user.deleteMany({ where: { schoolId: school.id } });
      await rawPrisma.school.delete({ where: { id: school.id } });
    }
  });

  it("menjamin isolasi lintas-tenant penuh di seluruh modul dan menolak teacher non-wali kelas", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const schoolA = await rawPrisma.school.create({
      data: {
        name: `Audit Isolasi A ${suffix}`,
        slug: `audit-iso-a-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({}),
      },
    });
    const schoolB = await rawPrisma.school.create({
      data: {
        name: `Audit Isolasi B ${suffix}`,
        slug: `audit-iso-b-${suffix}`,
        subscriptionStatus: "active",
        maxStudents: 50,
        featureFlags: featureFlagsSchema.parse({}),
      },
    });

    try {
      const [userA, userB] = await Promise.all([
        rawPrisma.user.create({
          data: {
            schoolId: schoolA.id,
            authUserId: `iso-a-${suffix}`,
            name: "User A",
            email: `iso-a-${suffix}@uji.sch.id`,
            role: "teacher",
            isActive: true,
          },
        }),
        rawPrisma.user.create({
          data: {
            schoolId: schoolB.id,
            authUserId: `iso-b-${suffix}`,
            name: "User B",
            email: `iso-b-${suffix}@uji.sch.id`,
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

      const [classANonHomeroom, classB] = await Promise.all([
        rawPrisma.class.create({
          data: {
            schoolId: schoolA.id,
            academicYearId: yearA.id,
            name: "9A",
            homeroomTeacherId: null,
          },
        }),
        rawPrisma.class.create({
          data: {
            schoolId: schoolB.id,
            academicYearId: yearB.id,
            name: "7B",
          },
        }),
      ]);

      const [subjectA, subjectB] = await Promise.all([
        rawPrisma.subject.create({
          data: { schoolId: schoolA.id, name: "Biologi" },
        }),
        rawPrisma.subject.create({
          data: { schoolId: schoolB.id, name: "Fisika" },
        }),
      ]);

      const [studentA, studentB] = await Promise.all([
        rawPrisma.student.create({
          data: {
            schoolId: schoolA.id,
            classId: classANonHomeroom.id,
            nis: "ISO-A",
            fullName: "Siswa A",
            status: "active",
          },
        }),
        rawPrisma.student.create({
          data: {
            schoolId: schoolB.id,
            classId: classB.id,
            nis: "ISO-B",
            fullName: "Siswa B",
            parentWaNumber: "6281222333444",
            status: "active",
          },
        }),
      ]);

      const feeB = await rawPrisma.feeType.create({
        data: {
          schoolId: schoolB.id,
          name: "SPP B",
          defaultAmount: 250000,
          billingCycle: "monthly",
        },
      });
      const invoiceB = await rawPrisma.invoice.create({
        data: {
          schoolId: schoolB.id,
          studentId: studentB.id,
          feeTypeId: feeB.id,
          invoiceNumber: `INV-ISO-${suffix}`,
          amount: 250000,
          paidAmount: 0,
          status: "unpaid",
        },
      });
      const paymentB = await rawPrisma.payment.create({
        data: {
          schoolId: schoolB.id,
          invoiceId: invoiceB.id,
          amount: 50000,
          paymentMethod: "cash",
          source: "manual",
          recordedBy: userB.id,
        },
      });
      const txB = await rawPrisma.paymentTransaction.create({
        data: {
          schoolId: schoolB.id,
          invoiceId: invoiceB.id,
          provider: "mock",
          mode: "sandbox",
          externalId: `SBX-ISO-${suffix}`,
          amount: 200000,
          status: "pending",
          createdBy: userB.id,
        },
      });

      // Guru A ditolak mengakses kelas 9A di sekolahnya sendiri karena bukan wali kelas
      await assert.rejects(
        () =>
          saveAttendanceBatchService(schoolA.id, userA.id, "teacher", {
            classId: classANonHomeroom.id,
            date: "2026-12-06",
            records: [{ studentId: studentA.id, status: "present" }],
          }),
        ForbiddenError
      );

      await assert.rejects(
        () =>
          saveGradesBatchService(schoolA.id, userA.id, "teacher", {
            classId: classANonHomeroom.id,
            subjectId: subjectA.id,
            assessmentType: "quiz",
            title: "Uji Non-Wali",
            maxScore: 100,
            semester: 1,
            assessedAt: "2026-12-06",
            records: [{ studentId: studentA.id, score: 80 }],
          }),
        ForbiddenError
      );

      // Tenant A tidak dapat membaca ID milik Sekolah B melalui db.forTenant(schoolA.id)
      const tenantA = db.forTenant(schoolA.id);
      const [
        readStudentB,
        readInvoiceB,
        readPaymentB,
        readTxB,
        readSubjectB,
      ] = await Promise.all([
        tenantA.student.findFirst({ where: { id: studentB.id } }),
        tenantA.invoice.findFirst({ where: { id: invoiceB.id } }),
        tenantA.payment.findFirst({ where: { id: paymentB.id } }),
        tenantA.paymentTransaction.findFirst({ where: { id: txB.id } }),
        tenantA.subject.findFirst({ where: { id: subjectB.id } }),
      ]);

      assert.equal(readStudentB, null);
      assert.equal(readInvoiceB, null);
      assert.equal(readPaymentB, null);
      assert.equal(readTxB, null);
      assert.equal(readSubjectB, null);

      await assert.rejects(
        () =>
          recordManualPaymentService(schoolA.id, userA.id, {
            invoiceId: invoiceB.id,
            amount: 10000,
            paymentMethod: "cash",
          }),
        /tidak ditemukan/
      );
      await assert.rejects(
        () => voidInvoiceService(schoolA.id, { invoiceId: invoiceB.id }),
        /tidak ditemukan/
      );
    } finally {
      await rawPrisma.grade.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
      await rawPrisma.attendance.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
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
      await rawPrisma.subject.deleteMany({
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
