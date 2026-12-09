"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ExternalLink, Send, X } from "lucide-react";
import { SandboxBanner } from "@/components/sandbox-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type PreparedWaRecipient } from "@/lib/teacher/schemas";
import {
  dispatchTeacherWaBatchAction,
  markWaLogManualSentAction,
  type WaDispatchActionResult,
} from "./actions";

interface WaDispatchModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  messageType: "attendance" | "grades";
  classId: string;
  referenceDate: string | null;
  whatsappGatewayEnabled: boolean;
  sandboxMode: boolean;
  initialRecipients: PreparedWaRecipient[];
  onDoneFeedback: (msg: string, ok: boolean) => void;
}

export function WaDispatchModal({
  open,
  onClose,
  title,
  subtitle,
  messageType,
  classId,
  referenceDate,
  whatsappGatewayEnabled,
  sandboxMode,
  initialRecipients,
  onDoneFeedback,
}: WaDispatchModalProps) {
  const router = useRouter();
  const [isSending, startSending] = useTransition();
  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const r of initialRecipients) {
      map[r.studentId] = r.defaultSelected;
    }
    return map;
  });
  const [messagesMap, setMessagesMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const r of initialRecipients) {
      map[r.studentId] = r.messageBody;
    }
    return map;
  });
  const [dispatchResult, setDispatchResult] =
    useState<WaDispatchActionResult | null>(null);
  const [markedIds, setMarkedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedValidRecipients = initialRecipients.filter(
    (r) => selectedMap[r.studentId]
  );

  function handleDispatch(preferFallbackWaMe: boolean) {
    if (selectedValidRecipients.length === 0) return;

    startSending(async () => {
      const res = await dispatchTeacherWaBatchAction({
        messageType,
        classId,
        referenceDate,
        preferFallbackWaMe,
        recipients: selectedValidRecipients.map((r) => ({
          studentId: r.studentId,
          messageBody: messagesMap[r.studentId] ?? r.messageBody,
        })),
      });
      setDispatchResult(res);
      onDoneFeedback(res.message, res.ok);
      router.refresh();
    });
  }

  function handleMarkManualSent(waLogId: string) {
    startSending(async () => {
      const res = await markWaLogManualSentAction(waLogId);
      if (res.ok) {
        setMarkedIds((prev) => ({ ...prev, [waLogId]: true }));
        router.refresh();
      }
    });
  }

  return (
    <div
      className="animate-backdrop-fade fixed inset-0 z-50 flex items-end justify-center bg-text-primary/40 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-dispatch-modal-title"
    >
      <div className="animate-modal-pop flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-[16px] border border-default bg-surface shadow-[0_4px_16px_rgba(15,23,42,0.08)] sm:rounded-[16px]">
        <div className="flex items-start justify-between gap-3 border-b border-default px-4 py-4 sm:px-6">
          <div>
            <h2
              id="wa-dispatch-modal-title"
              className="text-base font-semibold text-text-primary"
            >
              {title}
            </h2>
            <p className="mt-0.5 text-xs text-secondary">{subtitle}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="touch"
            onClick={onClose}
            aria-label="Tutup pratinjau WA"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {sandboxMode ? <SandboxBanner compact /> : null}

          {!whatsappGatewayEnabled ? (
            <div className="rounded-[12px] border border-default bg-infobg px-4 py-3 text-xs text-infotext">
              WA Gateway belum diaktifkan untuk sekolah ini. Anda tetap dapat menggunakan jalur gratis{" "}
              <strong>Buka WhatsApp (wa.me)</strong> untuk mengirim langsung ke wali murid.
            </div>
          ) : null}

          {dispatchResult ? (
            <div className="space-y-2 rounded-[12px] border border-default bg-subtle p-4">
              <p
                className={`text-sm font-semibold ${
                  dispatchResult.ok ? "text-successtext" : "text-dangertext"
                }`}
              >
                {dispatchResult.message}
              </p>

              <div className="space-y-2">
                {dispatchResult.outcomes.map((item) => (
                  <div
                    key={item.studentId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-default bg-surface px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-text-primary">
                        {item.studentName}
                      </span>
                      {item.error ? (
                        <p className="text-dangertext">{item.error}</p>
                      ) : (
                        <p className="text-secondary">
                          {item.channel === "wa_me"
                            ? "Link wa.me siap dibuka"
                            : "Terkirim simulasi sandbox"}
                        </p>
                      )}
                    </div>

                    {item.waMeUrl ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={item.waMeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] bg-brand-primary px-3 text-xs font-semibold text-surface hover:bg-brand-primary/90"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Buka WhatsApp
                        </a>
                        {item.waLogId ? (
                          markedIds[item.waLogId] ? (
                            <Badge variant="success">Sudah Terkirim</Badge>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="touch"
                              disabled={isSending}
                              onClick={() => handleMarkManualSent(item.waLogId!)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Tandai Terkirim
                            </Button>
                          )
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="space-y-3">
            {initialRecipients.map((item) => {
              const checked = Boolean(selectedMap[item.studentId]);
              return (
                <div
                  key={item.studentId}
                  className="space-y-2.5 rounded-[12px] border border-default bg-surface p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        disabled={!item.hasValidWa}
                        checked={checked}
                        onChange={(e) =>
                          setSelectedMap((prev) => ({
                            ...prev,
                            [item.studentId]: e.target.checked,
                          }))
                        }
                        className="h-5 w-5 accent-brand-primary"
                      />
                      <div>
                        <p className="text-sm font-semibold text-text-primary">
                          {item.studentName}
                        </p>
                        <p className="text-xs tabular-nums text-secondary">
                          WA Wali:{" "}
                          {item.hasValidWa ? (
                            <span className="font-medium text-text-primary">
                              {item.maskedWa}
                            </span>
                          ) : (
                            <span className="font-semibold text-dangertext">
                              - (Nomor WA belum valid/diisi)
                            </span>
                          )}
                        </p>
                      </div>
                    </label>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!item.hasValidWa ? (
                        <Badge variant="neutral">Dilewati (-)</Badge>
                      ) : null}
                      {item.duplicateWarning ? (
                        <Badge variant="warning" className="gap-1">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Pernah Dikirim
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  {item.hasValidWa && checked ? (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-secondary">
                        Pratinjau Pesan (dapat diedit)
                      </label>
                      <textarea
                        rows={5}
                        value={messagesMap[item.studentId] ?? item.messageBody}
                        onChange={(e) =>
                          setMessagesMap((prev) => ({
                            ...prev,
                            [item.studentId]: e.target.value,
                          }))
                        }
                        className="w-full rounded-[8px] border border-default bg-subtle p-3 text-xs leading-relaxed text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-default bg-subtle px-4 py-3 sm:px-6">
          <span className="text-xs font-semibold tabular-nums text-secondary">
            {selectedValidRecipients.length} siswa dipilih
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="touch" onClick={onClose}>
              Tutup
            </Button>
            <Button
              type="button"
              variant={whatsappGatewayEnabled ? "secondary" : "default"}
              size="touch"
              disabled={isSending || selectedValidRecipients.length === 0}
              onClick={() => handleDispatch(true)}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Buka WhatsApp (wa.me)
            </Button>
            {whatsappGatewayEnabled ? (
              <Button
                type="button"
                size="touch"
                disabled={isSending || selectedValidRecipients.length === 0}
                onClick={() => handleDispatch(false)}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {isSending ? "Mengirim..." : "Kirim WA Gateway (Sandbox)"}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
