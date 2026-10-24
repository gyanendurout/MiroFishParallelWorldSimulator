"use client";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";

import { SegmentedControl } from "@/components/shared/segmented-control";
import { useMounted } from "@/components/shared/use-media-query";

type ThemeChoice = "system" | "light" | "dark";

const OPTIONS = [
  { value: "system", label: "System", icon: <MonitorIcon aria-hidden /> },
  { value: "light", label: "Light", icon: <SunIcon aria-hidden /> },
  { value: "dark", label: "Dark", icon: <MoonIcon aria-hidden /> },
] as const;

/** UI §5.8: radiogroup System · Light · Dark, persisted by next-themes. Nothing is checked until hydration. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const value = mounted ? ((theme as ThemeChoice | undefined) ?? "system") : null;
  return (
    <SegmentedControl<ThemeChoice>
      label="Theme"
      name="pws-theme"
      options={OPTIONS}
      value={value}
      onChange={setTheme}
    />
  );
}
