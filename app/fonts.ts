import { IBM_Plex_Sans, JetBrains_Mono, Newsreader } from "next/font/google";

/**
 * Type families per docs/UI_DESIGN_SYSTEM.md section 3.7 (display + reading, UI, data).
 * All three are variable fonts, so `weight` is omitted. app/globals.css maps these variables to the
 * role tokens --font-display, --font-sans and --font-mono (with full fallback stacks).
 */
export const fontSerif = Newsreader({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  display: "swap",
  variable: "--font-newsreader",
  fallback: ["Iowan Old Style", "Charter", "Georgia", "serif"],
});

export const fontSans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-plex-sans",
  fallback: ["Segoe UI", "system-ui", "sans-serif"],
});

export const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains-mono",
  preload: false,
  fallback: ["ui-monospace", "Menlo", "Consolas", "monospace"],
});

export const fontVariables = [fontSerif.variable, fontSans.variable, fontMono.variable].join(" ");
