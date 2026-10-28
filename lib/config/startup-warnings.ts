import { createLogger } from "@/lib/utils/logger";

import { getEnv } from "./env";
import { nodeEnv } from "./runtime";

const log = createLogger("startup");

/**
 * ARCHITECTURE.md section 9.4: `LOG_PROMPTS=true` writes prompt text to the ledger and the logs, which a production
 * deployment should not do silently. One warning at server start; returns whether it was logged.
 */
export function warnAboutStartupConfig(): boolean {
  if (nodeEnv() !== "production" || !getEnv().LOG_PROMPTS) return false;
  log.warn("config.log_prompts_enabled", {
    message:
      "LOG_PROMPTS is on in production: prompt text is stored in llm_calls and may reach the logs. Turn it off unless you are debugging.",
  });
  return true;
}
