"use client";

import { toast } from "sonner";

type ToastAction = Readonly<{ label: string; onClick: () => void }>;

/** UI §5.8 / §8.5: past tense, ≤ 8 words; errors persist until dismissed; toasts never take focus. */
export const notify = {
  success(message: string, action?: ToastAction): void {
    toast.success(message, action ? { action } : undefined);
  },
  info(message: string): void {
    toast(message);
  },
  error(message: string): void {
    toast.error(message, { duration: Number.POSITIVE_INFINITY });
  },
};
