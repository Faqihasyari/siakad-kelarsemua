import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getPaymentGateway,
  MockPaymentGateway,
  signMockPaymentWebhook,
} from "./index";

describe("MockPaymentGateway", () => {
  it("membuat payment link sandbox lokal tanpa panggilan fetch eksternal", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      throw new Error("Tidak boleh memanggil fetch di mode sandbox");
    }) as typeof fetch;

    try {
      const gateway = getPaymentGateway();
      assert.ok(gateway instanceof MockPaymentGateway);
      assert.equal(gateway.mode, "sandbox");
      assert.equal(gateway.provider, "mock");

      const link = await gateway.createPaymentLink({
        schoolId: "11111111-1111-4111-8111-111111111111",
        invoiceId: "22222222-2222-4222-8222-222222222222",
        invoiceNumber: "INV-202612-001",
        amount: 500000,
        studentName: "Ahmad Fauzi",
        description: "SPP Desember 2026",
      });

      assert.equal(link.mode, "sandbox");
      assert.equal(link.provider, "mock");
      assert.ok(link.externalId.startsWith("SBX-PAY-"));
      assert.ok(link.paymentUrl.includes(link.externalId));
      assert.equal(fetchCalled, false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("memverifikasi signature HMAC-SHA256 dan menolak signature tidak valid", async () => {
    const secret = "sandbox-secret-uji";
    const gateway = new MockPaymentGateway({
      appUrl: "http://localhost:3000",
      webhookSecret: secret,
    });

    const rawBody = JSON.stringify({
      externalId: "SBX-PAY-TEST-001",
      status: "paid",
      amount: 500000,
    });
    const validSig = signMockPaymentWebhook(rawBody, secret);

    const verified = await gateway.verifyWebhook({ rawBody, signature: validSig });
    assert.equal(verified.externalId, "SBX-PAY-TEST-001");
    assert.equal(verified.status, "paid");
    assert.equal(verified.amount, 500000);

    await assert.rejects(
      () => gateway.verifyWebhook({ rawBody, signature: "wrong-signature" }),
      /Signature webhook tidak valid/
    );
  });
});
