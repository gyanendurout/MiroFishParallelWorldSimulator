import { isNodeRuntime } from "@/lib/config/runtime";

/** Next.js server start hook: one-time configuration warnings (ARCHITECTURE.md section 9.4). */
export async function register(): Promise<void> {
  if (!isNodeRuntime()) return;
  const { warnAboutStartupConfig } = await import("@/lib/config/startup-warnings");
  warnAboutStartupConfig();
}
