import { serve } from "inngest/next";

import { functions } from "@/lib/jobs/functions";
import { inngest } from "@/lib/jobs/inngest";
import { inngestServeOptions } from "@/lib/jobs/serve-options";

// Vercel cap for each Inngest step invocation (DESIGN.md section 3); checkpointing.maxRuntime stays below it.
// Set in code rather than vercel.json: per-route code config takes precedence and travels with the route.
export const maxDuration = 300;

export const { GET, POST, PUT } = serve({ client: inngest, functions, ...inngestServeOptions() });
