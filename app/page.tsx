import { APP_NAME, APP_TAGLINE } from "@/lib/config/app";

// Placeholder until the scenario dashboard (docs/UI_DESIGN_SYSTEM.md section 6.1) is built.
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center gap-4 px-6 py-16">
      <h1 className="font-display text-5xl leading-tight tracking-tight">{APP_NAME}</h1>
      <p className="text-lg text-muted-foreground">{APP_TAGLINE}</p>
    </main>
  );
}
