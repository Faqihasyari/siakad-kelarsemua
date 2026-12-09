import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildWaMeLink,
  getWhatsAppGateway,
  maskWaNumber,
  MockWhatsAppGateway,
  normalizeWaNumber,
} from "./index";

describe("WhatsApp utilities (normalizeWaNumber, maskWaNumber, buildWaMeLink)", () => {
  it("menormalisasi format 08..., +628..., 8..., serta spasi/strip/tanda kurung menjadi 628...", () => {
    assert.equal(normalizeWaNumber("081234567890"), "6281234567890");
    assert.equal(normalizeWaNumber("+62 812-3456-7890"), "6281234567890");
    assert.equal(normalizeWaNumber("(0813) 9876-5432"), "6281398765432");
    assert.equal(normalizeWaNumber("6285611223344"), "6285611223344");
    assert.equal(normalizeWaNumber("8123456789"), "628123456789");
  });

  it("mengembalikan null untuk nomor kosong, pendek, mengandung huruf, atau bukan format 628...", () => {
    assert.equal(normalizeWaNumber(""), null);
    assert.equal(normalizeWaNumber(null), null);
    assert.equal(normalizeWaNumber("0812345"), null);
    assert.equal(normalizeWaNumber("0215550100"), null);
    assert.equal(normalizeWaNumber("0812abcd5678"), null);
    assert.equal(normalizeWaNumber("+1-555-010-9999"), null);
  });

  it("memasking nomor WA secara konsisten untuk tampilan log", () => {
    assert.equal(maskWaNumber("081234567801"), "6281****7801");
    assert.equal(maskWaNumber("+6285611223344"), "6285****3344");
    assert.equal(maskWaNumber("invalid"), "Nomor tidak valid");
  });

  it("membentuk link wa.me ter-encode termasuk karakter Indonesia dan baris baru", () => {
    const msg = "Yth. Bapak/Ibu,\nLaporan ananda Ahmad: Hadir (100%).";
    const link = buildWaMeLink("+62 812-3456-7890", msg);

    assert.ok(link.startsWith("https://wa.me/6281234567890?text="));
    const url = new URL(link);
    assert.equal(url.searchParams.get("text"), msg);
  });

  it("menolak buildWaMeLink jika nomor tidak valid atau pesan kosong", () => {
    assert.throws(() => buildWaMeLink("08123", "Halo"), /tidak valid/);
    assert.throws(() => buildWaMeLink("081234567890", "   "), /kosong/);
  });
});

describe("MockWhatsAppGateway", () => {
  it("mengirim simulasi sandbox tanpa panggilan jaringan eksternal (fetch)", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      throw new Error("Tidak boleh memanggil fetch di mode sandbox");
    }) as typeof fetch;

    try {
      const gateway = getWhatsAppGateway();
      assert.ok(gateway instanceof MockWhatsAppGateway);
      assert.equal(gateway.mode, "sandbox");
      assert.equal(gateway.provider, "mock");

      const res = await gateway.sendMessage({
        to: "0812-3456-7890",
        message: "Laporan kehadiran ananda Ahmad Fauzi: Hadir.",
      });
      assert.equal(res.ok, true);
      assert.equal(res.status, "sent");
      assert.equal(res.mode, "sandbox");
      assert.equal(fetchCalled, false);

      const badRes = await gateway.sendMessage({
        to: "123",
        message: "Pesan",
      });
      assert.equal(badRes.ok, false);
      assert.equal(badRes.status, "failed");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
