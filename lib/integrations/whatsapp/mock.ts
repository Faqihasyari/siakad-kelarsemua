import {
  type SendWaInput,
  type SendWaResult,
  type WhatsAppGateway,
} from "./types";
import { normalizeWaNumber } from "./utils";

/**
 * Adapter WhatsApp Gateway mode sandbox/mock (biaya Rp 0, tanpa panggilan jaringan eksternal).
 * Pesan tidak benar-benar dikirim ke perangkat wali; status disimulasikan sebagai `sent`.
 */
export class MockWhatsAppGateway implements WhatsAppGateway {
  readonly provider = "mock" as const;
  readonly mode = "sandbox" as const;

  async sendMessage(input: SendWaInput): Promise<SendWaResult> {
    const normalized = normalizeWaNumber(input.to);
    if (!normalized) {
      return {
        ok: false,
        provider: this.provider,
        mode: this.mode,
        status: "failed",
        providerMessageId: null,
        errorMessage: "Nomor WhatsApp belum diisi atau tidak valid.",
      };
    }

    if (!input.message.trim()) {
      return {
        ok: false,
        provider: this.provider,
        mode: this.mode,
        status: "failed",
        providerMessageId: null,
        errorMessage: "Isi pesan tidak boleh kosong.",
      };
    }

    return {
      ok: true,
      provider: this.provider,
      mode: this.mode,
      status: "sent",
      providerMessageId: null,
    };
  }
}
