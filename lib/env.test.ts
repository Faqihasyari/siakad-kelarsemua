import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseEnv } from "./env";

describe("lib/env parseEnv", () => {
  it("jatuh aman ke sandbox dan mock saat env integrasi kosong atau tidak valid", () => {
    const parsed = parseEnv({
      NODE_ENV: "development",
      APP_ENV: "development",
      PAYMENT_GATEWAY_MODE: "invalid_mode",
      PAYMENT_PROVIDER: "unknown",
      WA_GATEWAY_MODE: "",
      WA_PROVIDER: "",
    });

    assert.equal(parsed.PAYMENT_GATEWAY_MODE, "sandbox");
    assert.equal(parsed.PAYMENT_PROVIDER, "mock");
    assert.equal(parsed.WA_GATEWAY_MODE, "sandbox");
    assert.equal(parsed.WA_PROVIDER, "mock");
    assert.equal(parsed.WA_SEND_DELAY_MS, 1500);
  });

  it("menerima format kunci Supabase terbaru sb_publishable_ dan sb_secret_", () => {
    const parsed = parseEnv({
      NODE_ENV: "development",
      APP_ENV: "development",
      NEXT_PUBLIC_SUPABASE_URL: "https://contoh.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_demo_key_12345",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_demo_key_12345",
    });

    assert.equal(parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY, "sb_publishable_demo_key_12345");
    assert.equal(parsed.SUPABASE_SERVICE_ROLE_KEY, "sb_secret_demo_key_12345");
  });

  it("menolak PAYMENT_GATEWAY_MODE=production di luar runtime production", () => {
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: "development",
          APP_ENV: "development",
          PAYMENT_GATEWAY_MODE: "production",
          PAYMENT_PROVIDER: "midtrans",
          PAYMENT_PROD_API_KEY: "key",
          PAYMENT_PROD_WEBHOOK_SECRET: "secret",
        }),
      /ditolak/
    );
  });

  it("menolak mode production jika kredensial production kosong atau provider masih mock", () => {
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: "production",
          APP_ENV: "production",
          WA_GATEWAY_MODE: "production",
          WA_PROVIDER: "mock",
          WA_PROD_API_TOKEN: "",
        }),
      /mewajibkan/
    );
  });

  it("mengizinkan mode production jika runtime dan kredensial lengkap", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      APP_ENV: "production",
      PAYMENT_GATEWAY_MODE: "production",
      PAYMENT_PROVIDER: "midtrans",
      PAYMENT_PROD_API_KEY: "prod-key",
      PAYMENT_PROD_WEBHOOK_SECRET: "prod-secret",
      WA_GATEWAY_MODE: "production",
      WA_PROVIDER: "fonnte",
      WA_PROD_API_TOKEN: "wa-token",
    });

    assert.equal(parsed.PAYMENT_GATEWAY_MODE, "production");
    assert.equal(parsed.WA_GATEWAY_MODE, "production");
  });
});
