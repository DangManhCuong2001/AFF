"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastType = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  type: ToastType;
  text: string;
  durationMs?: number;
}

const TOAST_EVENT = "vipee:toast";

export function showToast(
  input: { type?: ToastType; text: string; durationMs?: number } | string
) {
  if (typeof window === "undefined") return;
  const payload =
    typeof input === "string"
      ? { type: "info" as ToastType, text: input }
      : {
          type: input.type || ("info" as ToastType),
          text: input.text,
          durationMs: input.durationMs,
        };
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: payload }));
}

export function ToastHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ type: ToastType; text: string; durationMs?: number }>).detail;
      if (!detail?.text) return;
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const item: ToastItem = {
        id,
        type: detail.type || "info",
        text: detail.text,
        durationMs: detail.durationMs ?? (detail.type === "error" ? 7000 : 5000),
      };
      setToasts((prev) => [...prev.slice(-3), item]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, item.durationMs);
    };

    window.addEventListener(TOAST_EVENT, handler);
    return () => window.removeEventListener(TOAST_EVENT, handler);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-md w-[calc(100vw-2.5rem)] pointer-events-none">
      {toasts.map((t) => {
        const isOk = t.type === "success";
        const isErr = t.type === "error";
        return (
          <div
            key={t.id}
            style={{ animation: "vipee-toast-in 0.22s ease-out" }}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl px-4 py-3.5 text-sm shadow-2xl backdrop-blur-xl border ${
              isOk
                ? "bg-[#0d1f1a]/95 border-emerald-400/45 text-emerald-100"
                : isErr
                  ? "bg-[#230d15]/95 border-rose-400/45 text-rose-100"
                  : "bg-[#141422]/95 border-pink-400/40 text-zinc-100"
            }`}
          >
            {isOk ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : isErr ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-pink-400 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 leading-relaxed text-xs sm:text-sm break-words">
              {t.text}
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="p-0.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white shrink-0"
              aria-label="Đóng thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
