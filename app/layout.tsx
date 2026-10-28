import type { Metadata } from "next";
import { headers } from "next/headers";

import { TexturePatterns } from "@/components/charts/texture-patterns";
import { RouteFocus } from "@/components/layout/route-focus";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { SystemBanners } from "@/components/layout/system-banners";
import { Toaster } from "@/components/layout/toaster";
import { bannersFor } from "@/features/settings/view-models";
import { APP_NAME, APP_SHORT, APP_TAGLINE } from "@/lib/config/app";
import { getEnv } from "@/lib/config/env";

import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_SHORT}` },
  description: APP_TAGLINE,
};

/** Set on the request by proxy.ts together with the nonce CSP (ARCHITECTURE §10.6). */
const NONCE_HEADER = "x-nonce";

/**
 * Chart texture defs, providers, the skip link, the env-derived system banners (PD-39), route focus and the toaster; each page renders its own AppShell
 * (phase 4 plan PD-07). Reading the request nonce makes every page dynamic, which the nonce CSP needs anyway: Next
 * nonces its own scripts from the CSP header, and next-themes gets it for its inline pre-hydration script (PD-43).
 */
export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  const env = getEnv();
  const banners = bannersFor({
    AI_PROVIDER: env.AI_PROVIDER,
    JOB_DRIVER: env.JOB_DRIVER,
    keys: {
      ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
      OPENAI_API_KEY: env.OPENAI_API_KEY,
      OPENROUTER_API_KEY: env.OPENROUTER_API_KEY,
      INNGEST_EVENT_KEY: env.INNGEST_EVENT_KEY,
    },
  });
  return (
    <html lang="en" suppressHydrationWarning className={fontVariables}>
      <body data-mock={env.AI_PROVIDER === "mock" ? "true" : undefined}>
        <TexturePatterns />
        <ThemeProvider nonce={nonce}>
          <a
            href="#main"
            className="sr-only rounded-md border border-border bg-card px-4 py-2 font-medium text-foreground shadow-float focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-(--z-toast)"
          >
            Skip to content
          </a>
          <SystemBanners banners={banners} />
          {children}
          <RouteFocus />
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
