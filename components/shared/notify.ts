"use client";

import { createElement } from "react";
import { toast } from "sonner";

type ToastAction = Readonly<{ label: string; onClick: () => void }>;

/**
 * UI §5.8 / §8.5: past tense, ≤ 8 words; toasts never take focus. Errors persist until dismissed, so they carry a
 * close button, and they are announced assertively (§9): Sonner's region is polite, the alert role inside is not.
 */
export const notify = {
  success(message: string, action?: ToastAction): void {
    toast.success(message, action ? { action } : undefined);
  },
  info(message: string): void {
    toast(message);
  },
  error(message: string): void {
    toast.error(createElement("span", { role: "alert" }, message), {
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  },
};
