# Parallel World Simulator — UI Design System
- Status: **v1.0** (2026-10-18) · Owner: UI design lead · Short code: **PWS**
- Scope: every route in `app/`, every component in `components/` and `features/`.
- Relationship: `docs/design/DESIGN.md` owns product scope and IA (§8); this file owns visual, interaction, content and data-viz rules. If they disagree on scope, DESIGN.md wins; on look and behavior, this file wins.
- Direction: **Editorial research lab** — warm paper and ink where people read and decide; dark **observatory** windows where they look into the simulated world.

Contents: 1 Principles · 2 Visual direction · 3 Tokens (incl. paste-ready CSS) · 4 Layout · 5 Components · 6 Pages · 7 Data viz · 8 Content · 9 Accessibility & motion · 10 Implementation · 11 Alignment addendum (v0.2; supersedes conflicting lines)

---
## 1. Design principles
| # | Principle | What it means in the UI (testable) |
|---|---|---|
| P1 | **The question is the headline.** | Every scenario, run, report and card is titled by the user's question in the display serif. Internal IDs never appear as titles; they live in mono meta rows. |
| P2 | **Two materials: paper and glass.** | Paper (warm light surfaces, ink, hairline rules) = analysis, configuration, reading. Glass (`data-surface="observatory"`) = the simulated world: knowledge graph, live Feed/Forum, run monitor. A panel is one material, never both. |
| P3 | **Evidence before adjectives.** | Every prediction shows a range + likelihood; every quote links to its post; every chart has a table twin and a base ("n = 60 agents, Day 7"). |
| P4 | **Simulated, and it says so.** | Simulated content carries the world accent or a "Simulated" kicker, uses sim time ("Day 3 · 09:40"), never clock time. Agents have initials discs, never photos or generated faces. |
| P5 | **Calm while live.** | Live data polls every 2–3 s but the screen changes at most once per batch: values crossfade, posts arrive in groups, scroll position is never stolen ("↑ 12 new posts" pill). |
| P6 | **One color, one job.** | Vermilion = act / look here. Steel blue = the world. Teal ↔ madder = sentiment polarity. Eight press inks = segments. A color never does two jobs in one view (§3.4 lists the known near-collisions and the rule that prevents each). |
| P7 | **Plain words, calibrated numbers.** | Written for marketing and product people: no "LLM", "tokens" or "embeddings" outside Settings and cost detail. Likelihood words always come with numbers (§8.4). |

### 1.1 Anti-template checklist (applied)
| Banned pattern | PWS decision |
|---|---|
| Uniform card grid | Dashboard is a bento: the active or most recent scenario spans 2 columns; run monitor zones are 7/5 and 8/4, never 4/4/4. |
| Stock centered hero | No hero. Pages open with a left-aligned kicker + question headline + one primary action, like a journal article. |
| Library defaults as design | `--color-*: initial` removes Tailwind's palette; shadcn primitives are re-themed (radius, focus, density, type) per §5.0. |
| Flat, no layering | Paper sheets (`shadow-sheet`) sit on grained paper; observatory windows are inset glass with a bezel and graticule. |
| One radius / shadow everywhere | Radius encodes material: 4 px controls, 6 px paper, 10 px overlays, 14 px observatory windows. Four elevation levels (§3.6). |
| Gray-on-white + one accent | Warm paper/ink neutrals; three semantic accent families plus an eight-ink data palette, all validated. |
| Sidebar + cards + charts | Masthead top bar, no side rail (§4.1). Charts are editorial figures with titles that state findings. |
| Default font stack | Newsreader + IBM Plex Sans + JetBrains Mono, chosen for roles (§3.7). Inter and Geist rejected on purpose. |

Every route must show at least five of the ten required qualities. Built-in: scale-contrast hierarchy (display serif vs 13 px mono meta), non-uniform rhythm (§3.6), depth (paper vs glass), a real type pairing, semantic color, designed focus/hover/active states, editorial grid-breaking figures (`wide`/`full`), texture (paper grain, graticule), meaningful motion (round ticker, arriving posts), data viz as part of the system (§7).

---
## 2. Visual direction
A serious research instrument that is a pleasure to read. The frame is a well-made journal: warm uncoated paper, near-black ink, hairline column rules, section numbers hanging in the margin, sidenotes for sources, deks set in italic. Set into that page are **observatory windows** — deep blue-slate glass with a faint dot graticule — through which you watch the parallel world: luminous nodes of the knowledge graph, posts arriving on the Feed, threads growing on the Forum, a round ticker counting simulated days. Data is printed in eight press inks (cobalt, fern, orchid, saffron, iris, persimmon, sea, red). Vermilion is used the way an editor uses a red pencil: rarely, and only where you should act or look. The dark theme is a "night edition", not inverted grays: the page becomes warm charcoal with cream ink, and the observatory gets deeper and cooler than the page, so the window still reads as a window.

**Mood references (described, not copied):** a printed research journal page with marginal notes; a financial newspaper's chart desk (direct labels, hairline grids, takeaway titles); a planetarium viewport; risograph spot-ink posters; a lab notebook with instrument readouts in monospace; museum wall captions (short kicker, generous measure).

**Signature elements** (the things people remember): (1) the question headline in Newsreader; (2) the observatory window with bezel + graticule; (3) the mono round ticker `R07/12` with rolling digits; (4) the knowledge graph as a steel-blue star map with a single vermilion subject; (5) margin section numbers `§3` and numbered sidenotes in reports; (6) the masthead double rule; (7) the logo mark — two overlapping rings (ink and world blue) whose lens-shaped overlap is vermilion.

---
## 3. Design tokens
### 3.1 Architecture
| Layer | Where | Rule |
|---|---|---|
| Scope tokens | `app/globals.css`: `:root` (paper·light), `.dark` (paper·dark), `[data-surface="observatory"]`, `.dark [data-surface="observatory"]` | Literal `oklch()` values only. Dark and observatory blocks sit inside `@media screen`, so **print always renders paper·light** with no duplicated values. |
| Aliases | one `:root, .dark, [data-surface]` block | Every token defined as `var(--x)` (e.g. `--card-foreground`) is declared there so it re-resolves at each scope root (custom properties inherit *computed* values). |
| Theme mapping | `@theme inline` | Maps scope tokens to utilities (`bg-card`, `text-ink-2`, `bg-viz-cat-3`). `inline` makes utilities emit `var(--card)` directly, so nested observatory scopes work. |
| Palette lock | `--color-*: initial` and `--text-*: initial` | Tailwind's default palette and type scale do not exist: `bg-slate-100`, `text-white`, `text-3xl` fail to compile, by design. |
| Theme switch | `next-themes`: `attribute="class"`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`, `storageKey="pws-theme"` | Components never use `dark:` for color; tokens swap. The observatory is dark in both themes. |

Key swatches for design tools: paper `#f8f4ed`, sheet `#fdfbf7`, ink `#1d1914`, signal `#c2460d` (dark `#f28058`), world `#41668d` (dark `#6291ba`, glow `#7fc4ec`), night page `#14110e`, night sheet `#1b1814`, observatory `#0f1823` (light theme) / `#040912` (dark theme), observatory card `#17212e` / `#0a121d`.

### 3.2 Color roles
| Token (utility) | Role | Never use for |
|---|---|---|
| `background` · `card` · `popover` | Page paper · raised sheet · floating layer (elevation = lighter surface) | Text |
| `muted` · `secondary` · `accent` | Wells, table heads, skeleton base · secondary button fill · hover/selected wash | Large brand fields |
| `foreground` · `ink-2` · `muted-foreground` | Primary ink · secondary text · captions, axis labels, placeholders (all ≥ 4.5:1) | Disabled-only text (use opacity 0.45) |
| `border` · `border-strong` · `input` | Decorative hairline rules · emphasized rules, table frames · form-control borders (≥ 3:1) | Separating chart marks (use the 2 px surface gap) |
| `primary` (+`-hover`, `-foreground`), `ring`, `signal-ink`, `signal-wash` | **Signal (vermilion)**: one primary action per view, focus ring, active tab/TOC indicator, links, the subject entity, the emphasized series in comparisons, scheduled-event kickers | Sentiment, segments, decoration, any chart that encodes polarity by color |
| `world` (+`-foreground`), `world-ink`, `world-wash`, `world-glow`, `bezel` | **World (steel blue)**: simulated-world chrome: "Simulated" kickers, running state, agent-turn rules, current-round playhead, selection glow in the observatory, single-series bars | Primary actions |
| `positive` / `positive-ink`, `negative` / `negative-ink` | Sentiment polarity and good/bad deltas (always with sign and ▲/▼) | Status, identity |
| `destructive` (+`-foreground`) | Delete, cancel run, failed state (always icon + label) | Negative sentiment |
| `warning`, `warning-ink`, `warning-wash` | Paused, partial, cost ≥ 80% of cap, low-confidence flags (always icon + label) | Series color |
| `mark` · `scrim` | Text highlight (`::selection`, search hits, cited span) · modal backdrop | — |
| `viz-*` | Data marks only (§3.3, §7) | UI chrome, text |

There is deliberately **no green "success"**: completion is ink plus a check icon. Color is spent on what needs attention (warning, failure) and on the world (running).

### 3.3 Data-viz palettes
**Categorical "press inks" (segments): 8 slots, fixed order, never cycled.** Same hue per slot in every scope; the step changes with the surface (paper·light uses light steps; paper·dark and both observatory scopes use dark steps).

| Slot | Ink | Light step | Hex | Dark step | Hex | Notes |
|---|---|---|---|---|---|---|
| 1 | Cobalt | `oklch(0.540 0.150 262)` | `#3b6ac5` | `oklch(0.640 0.140 262)` | `#5c8ae1` | largest segment |
| 2 | Fern | `oklch(0.560 0.140 142)` | `#3c8836` | `oklch(0.590 0.140 142)` | `#46913f` | |
| 3 | Orchid | `oklch(0.670 0.140 352)` | `#d56e9e` | `oklch(0.640 0.150 352)` | `#ce6196` | 2.92:1 on page bg: relief |
| 4 | Saffron | `oklch(0.770 0.145 86)` | `#ddac2d` | `oklch(0.670 0.130 86)` | `#b98e1b` | 2.03:1 light: relief |
| 5 | Iris | `oklch(0.550 0.160 295)` | `#7a59c3` | `oklch(0.640 0.140 295)` | `#9379d7` | |
| 6 | Persimmon | `oklch(0.680 0.150 55)` | `#dd7b2b` | `oklch(0.640 0.140 60)` | `#c8741d` | 2.93:1 light: relief; near signal |
| 7 | Sea | `oklch(0.630 0.110 175)` | `#249e85` | `oklch(0.640 0.110 175)` | `#29a288` | near positive |
| 8 | Red | `oklch(0.590 0.170 25)` | `#cf4946` | `oklch(0.620 0.170 25)` | `#da534f` | near negative |

Order was chosen by enumerating all orderings (cobalt fixed first) under three constraints: adjacent CVD ΔE ≥ 8 and normal-vision ΔE ≥ 15 in both modes, first three slots valid all-pairs, and the hues nearest reserved semantics (persimmon, sea, red) pushed to slots 6–8, which are rarely used (worlds have 4–8 segments, usually 4–6). **Relief rule:** sub-3:1 slots in light mode require visible direct labels or the table view; every `ChartFigure` ships a table view and lines in those slots always get end labels.

**Sequential (world hue), index = magnitude 1 (low) → 7 (high).** Light: `#d9eafc #b4d5f8 #84b7ed #5c9dde #4182c7 #2f67a9 #224d85` (`oklch(0.930 0.030 250)` → `oklch(0.420 0.105 256)`). Dark, anchor flipped (low = near the surface): `#1f3751 #274c74 #2e669c #3b7fbb #5598d1 #75b2e3 #99cbf1`. Steps 1–7 for continuous heatmaps; **ordinal** use (tiers, buckets, ordered variants) starts at step 3.

**Diverging sentiment −1…+1: five stops, interpolate `in oklab`** (never `in oklch`, which would rotate the hue through orange):

| Stop | Bin | Light | Dark (paper·dark and observatory) |
|---|---|---|---|
| `viz-sent-n2` | −1.0 … −0.6 strongly negative | `oklch(0.500 0.165 26)` `#ae2e2c` | `oklch(0.700 0.150 26)` `#ed756c` |
| `viz-sent-n1` | −0.6 … −0.2 negative | `oklch(0.720 0.110 28)` `#e1897e` | `oklch(0.540 0.115 26)` `#a7514a` |
| `viz-sent-0` | −0.2 … +0.2 neutral | `oklch(0.880 0.006 80)` `#d9d7d3` | `oklch(0.370 0.008 75)` `#423f3b` |
| `viz-sent-p1` | +0.2 … +0.6 positive | `oklch(0.740 0.080 195)` `#69bbba` | `oklch(0.555 0.078 195)` `#2f8181` |
| `viz-sent-p2` | +0.6 … +1.0 strongly positive | `oklch(0.500 0.084 195)` `#067272` | `oklch(0.740 0.105 195)` `#48bfbf` |

Why teal ↔ madder rather than green ↔ red: at matched lightness green/red collapses to ΔE 2.5 under deuteranopia; blue-leaning teal against madder keeps ≥ 8.6. **Chart chrome:** `viz-grid` (hairline, about 1.2:1), `viz-axis` (baseline, about 2:1), `viz-other` (de-emphasis series and "Other": 2.8:1 light, ≥ 3.2:1 dark).

### 3.4 Validation: checks run (2026-10-18)
Method: every token converted OKLCH → sRGB with an explicit gamut check (all tokens in sRGB gamut); WCAG 2.x relative-luminance contrast for every text/surface and UI pair below; the categorical palette run through the dataviz six-checks validator (`validate_palette.js`: OKLCH lightness band, chroma ≥ 0.10, CVD ΔE under Machado-2009 protan/deutan, normal-vision floor ≥ 15, contrast vs surface) against the real chart surfaces: paper sheet `#fdfbf7`, page `#f8f4ed`, night sheet `#1b1814`, observatory card `#17212e` (light theme) and `#0a121d` (dark theme). Re-run on any token change with `pnpm check:tokens` (§10.4).

**Text, WCAG AA 4.5:1: minimum across background, card, muted and popover**

| Token | Paper·light | Paper·dark | Observatory·light | Observatory·dark |
|---|---|---|---|---|
| foreground | 14.86 | 13.55 | 12.24 | 14.65 |
| ink-2 | 7.82 | 9.07 | 8.48 | 10.15 |
| muted-foreground | 5.69 | 6.15 | 6.07 | 6.61 |
| signal-ink | 5.01 | 7.60 | 6.84 | 8.18 |
| world-ink | 5.90 | 8.29 | 7.46 | 8.92 |
| positive-ink / negative-ink | 5.14 / 5.52 | 8.55 / 7.27 | 7.70 / 6.54 | 9.21 / 7.82 |
| warning-ink | 4.77 | 9.30 | 8.37 | 10.01 |

**UI: 3:1 for component boundaries and marks, 4.5:1 for labels on fills**

| Pair | Paper·light | Paper·dark | Obs·light | Obs·dark |
|---|---|---|---|---|
| primary-foreground on primary | 4.87 | 6.94 | 6.94 | 6.94 |
| destructive-fg on destructive / world-fg on world | 6.21 / 5.79 | 5.61 / 5.63 | 5.61 / 5.63 | 5.61 / 5.63 |
| input border vs background / card | 3.33 / 3.53 | 3.47 / 3.26 | 3.38 / 3.07 | 3.40 / 3.20 |
| focus ring vs background / card | 4.16 / 4.41 | 7.71 / 7.25 | 7.32 / 6.65 | 8.17 / 7.70 |
| primary fill vs background | 4.59 | 7.17 | 6.81 | 7.60 |
| warning, positive, negative marks vs card | 3.59, 4.31, 5.35 | 9.36, 6.96, 5.29 | 8.59, 6.39, 4.86 | 9.95, 7.40, 5.63 |
| foreground on accent, secondary, washes, mark | ≥ 14.0 | ≥ 6.98 | ≥ 6.69 | ≥ 6.69 |

**Data viz (validator output)**

| Check | Result |
|---|---|
| Categorical, light, adjacent pairs | PASS: worst CVD ΔE 8.7 (deutan, slots 7↔8), worst normal ΔE 23.0; relief for slots 4, 6 (and 3 on page bg) |
| Categorical, dark, adjacent, on all three dark surfaces | PASS: worst CVD ΔE 8.3, worst normal ΔE 20.7, all slots ≥ 3:1 |
| First three slots, all pairs (scatter, graph, small multiples) | PASS: light CVD 11.6 / normal 24.4; dark CVD 10.3 / normal 20.5. All-pairs forms cap at three series (§7.2). |
| Sequential steps 3–7 as an ordinal ramp | PASS in both modes (monotone L, ΔL ≥ 0.06, light end ≥ 2:1, single hue) |
| Diverging mirrored stops (n2/p2, n1/p1) | min-CVD ΔE 11.4 / 8.6 light, 11.5 / 8.6 dark; adjacent bins ≥ 11.0 |

**Known near-collisions and the rule that prevents each** (normal-vision ΔE, light / dark)

| Pair | ΔE | Governing rule |
|---|---|---|
| signal ↔ negative | 4.7 / 7.1 | Signal never appears in a chart or component that encodes polarity by color; negative values always carry "−" and ▼. |
| signal ↔ slot 6 persimmon | 12.8 / 9.6 | Emphasis and comparison charts never show segment colors. |
| world ↔ slot 1 cobalt | 8.8 / 6.7 | World is chrome (rules, kickers, glow), never a series color next to segments. |
| positive ↔ slot 7 sea; negative ↔ slot 8 red | 7.9 / 7.2; 5.1 / 4.3 | Sentiment and segment identity never share a chart; on post cards the segment chip carries a name and the sentiment meter a signed value. |
| warning ↔ slot 4 saffron | 15.4 / 13.1 | Status always ships icon + label. |

### 3.5 Surfaces and texture
| Treatment | Spec |
|---|---|
| Paper grain | `body { background-image: var(--grain) }`: 180 px SVG fractal-noise tile, warm-dark specks at ≤ 5.5% alpha (light) or cream specks at ≤ 3.5% (dark). Never on cards (cards are clean sheets), off in print and under `forced-colors`. |
| Observatory window | `ObservatoryWindow` sets `data-surface="observatory"` plus the `window` utility: radius 14 px, inset 1 px `bezel`, 1 px top inner highlight, soft outer shadow, `color-scheme: dark`. Desktop: sits inside the page with a 12–16 px paper margin; < 768 px: bleeds edge to edge with radius 0. |
| Graticule | `graticule` utility: 1 px dots every 24 px at 8% foreground, the reticle on the glass. Static (does not pan with the graph). Only on observatory backgrounds; text always sits on opaque `card` surfaces above it. |
| Masthead double rule | 1 px `border` plus a 1 px `border-strong` rule 3 px below (pseudo-element). |
| Rules as structure | Sections on paper are separated by 1 px rules, not boxes. Cards are only for things acted on as a unit (scenario, template, quote, metric, agent). |

### 3.6 Shape, space and depth
| Radius | Value | Use |
|---|---|---|
| `rounded-sm` | 2 px | `kbd`, tags inside tables |
| `rounded-md` | 4 px | buttons, inputs, chips, toggles, chart data-ends (4 px, square at baseline) |
| `rounded-lg` | 6 px | paper cards, menus, popovers, tooltips |
| `rounded-xl` | 10 px | dialogs, sheets, drawers, toasts |
| `rounded-window` | 14 px | observatory windows |
| `rounded-full` | 9999 px | status pills, avatars, meters |

**Spacing.** Base 4 px (`--spacing: 0.25rem`). Allowed steps: 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 24 (4–96 px). Fluid named steps: `gutter` 16 → 40 px (page side padding), `stack` 24 → 40 px (between blocks in a column), `section` 40 → 96 px (between page sections). Rhythm rules: inside components use 8/12/16; card padding is asymmetric, 20 px top and 24 px sides/bottom, with the card header separated by a hairline rather than extra space; dense data (tables, logs) uses 8 × 12 px cells, rows 40 px (36 compact, 48 on coarse pointers); report prose uses 0.9 em paragraph spacing, 96 px above each section on desktop (48 px mobile), 40 px around figures.

| Elevation | Token | Use | In dark scopes |
|---|---|---|---|
| 0 Flat | none | page, sections, rules | — |
| 1 Sheet | `shadow-sheet` + 1 px `border` | cards, tables | the border carries it |
| 1h Lift | `shadow-lift` + `border-strong` | hovered or dragged cards | lighter `accent` surface |
| 2 Float | `shadow-float` | popover, menu, tooltip, toast | `popover` surface step + top highlight |
| 3 Overlay | `shadow-overlay` + `bg-scrim` | dialog, sheet, drawer | scrim 62% |
| W Window | `shadow-window` | observatory window (inset glass, never floats above content) | deeper surface + bezel |

Layering rules: one floating layer at a time (open menus close when a dialog opens); at most two stacked overlays (sheet → confirm); z-index scale `--z-sticky` 20 (table heads, report TOC, run header), `--z-header` 30 (masthead), `--z-drawer` 40 (docked log drawer), `--z-overlay` 50 (dialogs, sheets), `--z-popover` 60 (menus and tooltips, also above overlays), `--z-toast` 70. Use `z-(--z-header)`; never a literal z-index.

### 3.7 Typography
| Role | Family | Why this one | Fallback stack |
|---|---|---|---|
| Display + reading | **Newsreader** (variable `opsz` 6–72, `wght` 200–800, true italics) | Built for long-form screen reading. The optical-size axis gives crisp high-contrast cuts at 48–68 px and sturdier text cuts at 17–19 px, so one family covers headlines, report prose, deks and quotes. Reads "journal of record", not "startup". | `"Iowan Old Style", Charter, "Sitka Text", Cambria, Georgia, serif` |
| UI | **IBM Plex Sans** (variable `wght`, true italics, tabular figures) | Humanist grotesk with engineered details: an instrument voice that complements Newsreader's warmth, excellent at 13–15 px, not the default-template look. | `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif` |
| Data | **JetBrains Mono** (variable `wght`) | Clearest small-size mono: distinct 0/O and 1/l/I for IDs, handles, sim timestamps, round counters, logs. Ligatures disabled. | `ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace` |

Rejected: Inter and Geist (Geist is the create-next-app default; both read as template), Instrument Serif (one weight, no text cut), Fraunces (its soft/wonky axes read playful and heavy at text sizes), Geist Mono (weaker glyph distinction at 12 px).

```ts
// app/fonts.ts — all three are variable fonts: omit `weight` (next/font requires that when `axes` is set)
import { IBM_Plex_Sans, JetBrains_Mono, Newsreader } from "next/font/google";

export const fontSerif = Newsreader({
  subsets: ["latin", "latin-ext"], style: ["normal", "italic"], axes: ["opsz"],
  display: "swap", variable: "--font-newsreader",
  fallback: ["Iowan Old Style", "Charter", "Georgia", "serif"],
});
export const fontSans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"], style: ["normal", "italic"],
  display: "swap", variable: "--font-plex-sans",
  fallback: ["Segoe UI", "system-ui", "sans-serif"],
  // If the installed Next.js font metadata lists Plex Sans as static: add weight: ["400", "500", "600"]
});
export const fontMono = JetBrains_Mono({
  subsets: ["latin"], display: "swap", variable: "--font-jetbrains-mono", preload: false,
  fallback: ["ui-monospace", "Menlo", "Consolas", "monospace"],
});
// app/layout.tsx: <html lang="en" suppressHydrationWarning
//   className={`${fontSerif.variable} ${fontSans.variable} ${fontMono.variable}`}>
```

| Utility | Size 390 → 1440 px | Line height · tracking | Family · weight | Use |
|---|---|---|---|---|
| `text-display-xl` | 40 → 68 | 1.02 · −0.022 em | serif 400 | report title, hub question on wide screens |
| `text-display-lg` | 32 → 48 | 1.06 · −0.015 em | serif 400 | page question (hub, run, interview) |
| `text-display-md` | 26 → 36 | 1.12 · −0.01 em | serif 500 | report section heads, empty-state lines |
| `text-display-sm` | 20 → 24 | 1.2 · −0.005 em | serif 500 | card questions, panel and drawer titles |
| `text-lead` | 19 → 23 | 1.45 | serif 400 *italic* | deks, report standfirst |
| `text-quote` | 20 → 24 | 1.4 | serif 400 *italic* | QuoteCard, pull quotes |
| `text-prose` | 17 → 19 | 1.6 | serif 400 | report body, agent answers |
| `text-hero` | 48 → 64 | 1.0 · −0.02 em | sans 600, proportional figures | one hero figure per view, max |
| `text-stat` | 28 → 34 | 1.1 · −0.01 em | sans 600, proportional figures | MetricTile values |
| `text-xl` / `text-lg` | 20 / 17 | 1.35 / 1.45 | sans 600 / 500 | sans subheads, figure titles |
| `text-base` | 16 | 1.5 | sans 400 | body below 768 px, all inputs on touch |
| `text-md` | 15 | 1.5 | sans 400 | default UI text from 768 px |
| `text-sm` | 13 | 1.45 | sans 400/500 | dense tables, tooltips, secondary meta |
| `text-xs` | 12 | 1.4 | sans 500/600 | captions, axis ticks, `kicker` (uppercase, +0.08 em) |
| `readout` + `text-sm`/`text-xs` | 13 / 12 | 1.5 | mono 400/500, tabular, slashed zero | IDs, handles, sim time, cost, round ticker, logs |

Rules: headings `text-wrap: balance`, paragraphs `text-wrap: pretty`; prose measure 66 ch, UI paragraphs ≤ 72 ch, captions ≤ 60 ch; nothing below 12 px; tabular figures only where numbers align (tables, axes, readouts, timers); uppercase only in `kicker`; serif never for standalone figures (numbers inside a question headline are fine).

### 3.8 Motion
| Token | Value | Use |
|---|---|---|
| `--dur-1` | 80 ms | press feedback (translateY 1 px, fill darkens) |
| `--dur-2` | 140 ms | hover, color, border, toggle |
| `--dur-3` | 220 ms | popover, tab indicator, post arrival, digit tick |
| `--dur-4` | 320 ms | drawer and dialog enter, chart extend by one round |
| `--dur-5` | 480 ms | first chart draw (once per figure), page-level reveal |
| `--dur-fade` | 120 ms | opacity crossfade; survives reduced motion |
| `ease-enter` · `ease-exit` · `ease-move` · `ease-emphasis` | `cubic-bezier(0.22,1,0.36,1)` · `(0.55,0,1,0.45)` · `(0.65,0,0.35,1)` · `(0.2,0,0,1)` | entering · exiting (exit = 0.65 × enter duration) · repositioning · drawers |

Signature choreography, the **round tick** (whole sequence < 600 ms, nothing else moves): digits of `R07/12` roll up (`animate-tick`), the progress cell fills (`--dur-4`), MetricTile values crossfade (`--dur-fade`), charts extend one round with a clip reveal (`--dur-4`), new posts arrive (`animate-arrive`, 40 ms stagger, max 6 animated; the rest appear instantly). Knowledge graph: 120 warm-up ticks off-screen, then about 2 s of visible settling, then the simulation stops. Reduced motion (`prefers-reduced-motion: reduce`): `--dur-1…5` become 0 ms, only opacity crossfades remain, no translate/scale/clip reveals, beacon and skeleton breathing stop, the graph renders its converged layout, feed "Follow live" defaults to off. Never: parallax, scroll-jacking, bounce, looping decoration, animating width/height/top/left, durations over 500 ms.

### 3.9 Iconography
Lucide (`lucide-react`) at stroke 1.5, sizes 16 (inline, buttons), 20 (masthead, toolbars), 32 (empty states, stroke 1.25), always `currentColor`. Icon-only buttons need `aria-label` plus a tooltip. No emoji anywhere. Entity-type glyphs (graph and legends) are custom 12 px SVG shapes: ● person, ■ organization or brand, ◆ product, ▲ event, ⬢ community or place, ○ (ring) concept, policy or metric. Logo mark: two 12 px rings offset 6 px (ink, world), their lens-shaped overlap filled with signal; wordmark "Parallel World Simulator" in Newsreader 500, 18 px ("PWS" below 768 px).

### 3.10 Paste-ready `app/globals.css`
Requires Tailwind CSS v4, `tw-animate-css` (shadcn's animation set) and `next-themes`. Every value is the validated value from §3.3–§3.4. Custom CSS (base, utilities) uses literal values or scope tokens only, never Tailwind theme variables, so nothing depends on which theme variables Tailwind emits.

```css
/* app/globals.css: PWS design tokens v1.0 (source of truth: docs/UI_DESIGN_SYSTEM.md §3) */
@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:where(.dark, .dark *));

/* 1. Paper · light: default scope, also the print scope */
:root {
  color-scheme: light;
  --radius: 0.375rem;
  --background: oklch(0.968 0.010 82); --card: oklch(0.988 0.005 85); --popover: oklch(0.993 0.004 85);
  --muted: oklch(0.945 0.012 80); --secondary: oklch(0.925 0.014 80); --accent: oklch(0.930 0.016 78);
  --foreground: oklch(0.215 0.012 70); --ink-2: oklch(0.400 0.012 70); --muted-foreground: oklch(0.475 0.012 70);
  --border: oklch(0.880 0.013 76); --border-strong: oklch(0.800 0.015 74); --input: oklch(0.620 0.012 72);
  /* signal: vermilion, act / look here */
  --primary: oklch(0.560 0.170 40); --primary-hover: oklch(0.515 0.160 39); --primary-foreground: oklch(0.988 0.006 85);
  --ring: oklch(0.585 0.178 40); --signal-ink: oklch(0.520 0.160 40); --signal-wash: oklch(0.940 0.035 55);
  /* world: steel blue, the simulated world */
  --world: oklch(0.500 0.075 250); --world-foreground: oklch(0.988 0.006 85); --world-ink: oklch(0.465 0.080 252);
  --world-wash: oklch(0.940 0.016 245); --world-glow: oklch(0.500 0.075 250); --bezel: oklch(0.800 0.015 74);
  /* polarity and state */
  --positive: oklch(0.560 0.092 195); --positive-ink: oklch(0.490 0.080 195);
  --negative: oklch(0.540 0.165 26); --negative-ink: oklch(0.500 0.160 26);
  --destructive: oklch(0.505 0.165 25); --destructive-foreground: oklch(0.988 0.006 85);
  --warning: oklch(0.620 0.120 70); --warning-ink: oklch(0.520 0.105 70); --warning-wash: oklch(0.950 0.040 85);
  --mark: oklch(0.925 0.085 95); --scrim: oklch(0.200 0.020 70 / 0.45); --shadow-ink: oklch(0.250 0.020 70);
  /* data viz (light steps): categorical press inks, sequential world ramp, diverging sentiment, chrome */
  --viz-cat-1: oklch(0.540 0.150 262); --viz-cat-2: oklch(0.560 0.140 142); --viz-cat-3: oklch(0.670 0.140 352); --viz-cat-4: oklch(0.770 0.145 86);
  --viz-cat-5: oklch(0.550 0.160 295); --viz-cat-6: oklch(0.680 0.150 55); --viz-cat-7: oklch(0.630 0.110 175); --viz-cat-8: oklch(0.590 0.170 25);
  --viz-seq-1: oklch(0.930 0.030 250); --viz-seq-2: oklch(0.860 0.060 250); --viz-seq-3: oklch(0.765 0.095 250); --viz-seq-4: oklch(0.680 0.118 250);
  --viz-seq-5: oklch(0.595 0.125 252); --viz-seq-6: oklch(0.510 0.120 254); --viz-seq-7: oklch(0.420 0.105 256);
  --viz-sent-n2: oklch(0.500 0.165 26); --viz-sent-n1: oklch(0.720 0.110 28); --viz-sent-0: oklch(0.880 0.006 80);
  --viz-sent-p1: oklch(0.740 0.080 195); --viz-sent-p2: oklch(0.500 0.084 195);
  --viz-grid: oklch(0.915 0.008 80); --viz-axis: oklch(0.780 0.012 76); --viz-other: oklch(0.680 0.008 75);
  --grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .24 0 0 0 0 .2 0 0 0 0 .15 0 0 0 .055 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E");
  /* motion and layers (plain variables: duration-(--dur-3), z-(--z-header)) */
  --dur-1: 80ms; --dur-2: 140ms; --dur-3: 220ms; --dur-4: 320ms; --dur-5: 480ms; --dur-fade: 120ms;
  --z-sticky: 20; --z-header: 30; --z-drawer: 40; --z-overlay: 50; --z-popover: 60; --z-toast: 70;
}

@media screen {
  /* 2. Dark-step accents shared by paper·dark and every observatory */
  .dark, [data-surface="observatory"] {
    color-scheme: dark;
    --primary: oklch(0.720 0.150 40); --primary-hover: oklch(0.760 0.140 42); --primary-foreground: oklch(0.200 0.030 40);
    --ring: oklch(0.740 0.150 42); --signal-ink: oklch(0.770 0.135 45);
    --world: oklch(0.640 0.080 245); --world-foreground: oklch(0.180 0.025 250); --world-ink: oklch(0.780 0.070 240); --world-glow: oklch(0.790 0.090 235);
    --positive: oklch(0.700 0.105 195); --positive-ink: oklch(0.780 0.095 195); --negative: oklch(0.660 0.150 26); --negative-ink: oklch(0.760 0.120 28);
    --destructive: oklch(0.665 0.150 25); --destructive-foreground: oklch(0.200 0.030 25);
    --warning: oklch(0.800 0.130 80); --warning-ink: oklch(0.820 0.120 82);
    --scrim: oklch(0.080 0.015 250 / 0.62); --shadow-ink: oklch(0 0 0);
    --viz-cat-1: oklch(0.640 0.140 262); --viz-cat-2: oklch(0.590 0.140 142); --viz-cat-3: oklch(0.640 0.150 352); --viz-cat-4: oklch(0.670 0.130 86);
    --viz-cat-5: oklch(0.640 0.140 295); --viz-cat-6: oklch(0.640 0.140 60); --viz-cat-7: oklch(0.640 0.110 175); --viz-cat-8: oklch(0.620 0.170 25);
    --viz-seq-1: oklch(0.330 0.055 252); --viz-seq-2: oklch(0.410 0.080 252); --viz-seq-3: oklch(0.500 0.105 250); --viz-seq-4: oklch(0.580 0.115 248);
    --viz-seq-5: oklch(0.660 0.110 246); --viz-seq-6: oklch(0.740 0.095 244); --viz-seq-7: oklch(0.820 0.075 242);
    --viz-sent-n2: oklch(0.700 0.150 26); --viz-sent-n1: oklch(0.540 0.115 26); --viz-sent-0: oklch(0.370 0.008 75);
    --viz-sent-p1: oklch(0.555 0.078 195); --viz-sent-p2: oklch(0.740 0.105 195);
  }
  /* 3. Paper · dark: "night edition", warm charcoal and cream ink */
  .dark {
    --background: oklch(0.180 0.008 70); --card: oklch(0.212 0.009 70); --popover: oklch(0.238 0.010 70);
    --muted: oklch(0.240 0.009 70); --secondary: oklch(0.270 0.010 70); --accent: oklch(0.275 0.012 70);
    --foreground: oklch(0.935 0.012 85); --ink-2: oklch(0.810 0.012 82); --muted-foreground: oklch(0.700 0.012 80);
    --border: oklch(0.315 0.010 70); --border-strong: oklch(0.400 0.012 72); --input: oklch(0.525 0.012 75);
    --signal-wash: oklch(0.280 0.050 45); --world-wash: oklch(0.260 0.030 248); --warning-wash: oklch(0.290 0.045 80); --mark: oklch(0.420 0.080 95);
    --viz-grid: oklch(0.275 0.008 70); --viz-axis: oklch(0.420 0.010 72); --viz-other: oklch(0.520 0.010 75);
    --grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 .96 0 0 0 0 .9 0 0 0 .035 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E");
  }
  /* 4. Observatory inside the light theme: deep blue-slate glass */
  [data-surface="observatory"] {
    --background: oklch(0.205 0.026 254); --card: oklch(0.245 0.028 254); --popover: oklch(0.275 0.030 254);
    --muted: oklch(0.230 0.026 254); --secondary: oklch(0.300 0.030 254); --accent: oklch(0.295 0.032 254);
    --foreground: oklch(0.935 0.012 240); --ink-2: oklch(0.820 0.018 242); --muted-foreground: oklch(0.725 0.025 245);
    --border: oklch(0.340 0.030 252); --border-strong: oklch(0.420 0.035 250); --input: oklch(0.530 0.030 250);
    --signal-wash: oklch(0.300 0.050 45); --world-wash: oklch(0.300 0.045 248); --warning-wash: oklch(0.300 0.045 80);
    --mark: oklch(0.430 0.080 95); --bezel: oklch(0.400 0.040 250);
    --viz-grid: oklch(0.300 0.024 254); --viz-axis: oklch(0.440 0.030 252); --viz-other: oklch(0.540 0.020 250);
  }
  /* 5. Observatory inside the dark theme: deeper and cooler than the night page; the bezel defines the window */
  .dark [data-surface="observatory"] {
    --background: oklch(0.140 0.022 256); --card: oklch(0.180 0.025 256); --popover: oklch(0.212 0.028 256);
    --muted: oklch(0.165 0.023 256); --secondary: oklch(0.235 0.028 256); --accent: oklch(0.225 0.030 256);
    --muted-foreground: oklch(0.700 0.025 245); --border: oklch(0.285 0.030 254); --border-strong: oklch(0.360 0.034 252);
    --input: oklch(0.505 0.030 250); --bezel: oklch(0.360 0.040 250);
    --viz-grid: oklch(0.235 0.024 256); --viz-axis: oklch(0.380 0.030 254); --viz-other: oklch(0.520 0.020 250);
  }
}

/* 6. Aliases re-resolve at every scope root (custom properties inherit computed values) */
:root, .dark, [data-surface] {
  --card-foreground: var(--foreground); --popover-foreground: var(--foreground);
  --secondary-foreground: var(--foreground); --accent-foreground: var(--foreground);
  --chart-1: var(--viz-cat-1); --chart-2: var(--viz-cat-2); --chart-3: var(--viz-cat-3); --chart-4: var(--viz-cat-4); --chart-5: var(--viz-cat-5);
}
@media (prefers-reduced-motion: reduce) { :root { --dur-1: 0ms; --dur-2: 0ms; --dur-3: 0ms; --dur-4: 0ms; --dur-5: 0ms; } }

/* 7. Theme mapping (shadcn variable names kept so primitives keep working) */
@theme inline {
  --color-*: initial;
  --color-background: var(--background); --color-foreground: var(--foreground); --color-card: var(--card); --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover); --color-popover-foreground: var(--popover-foreground); --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover); --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary); --color-secondary-foreground: var(--secondary-foreground); --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground); --color-accent: var(--accent); --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive); --color-destructive-foreground: var(--destructive-foreground); --color-border: var(--border);
  --color-border-strong: var(--border-strong); --color-input: var(--input); --color-ring: var(--ring); --color-ink-2: var(--ink-2);
  --color-signal-ink: var(--signal-ink); --color-signal-wash: var(--signal-wash); --color-world: var(--world); --color-world-foreground: var(--world-foreground);
  --color-world-ink: var(--world-ink); --color-world-wash: var(--world-wash); --color-world-glow: var(--world-glow); --color-bezel: var(--bezel);
  --color-positive: var(--positive); --color-positive-ink: var(--positive-ink); --color-negative: var(--negative); --color-negative-ink: var(--negative-ink);
  --color-warning: var(--warning); --color-warning-ink: var(--warning-ink); --color-warning-wash: var(--warning-wash);
  --color-mark: var(--mark); --color-scrim: var(--scrim);
  --color-chart-1: var(--chart-1); --color-chart-2: var(--chart-2); --color-chart-3: var(--chart-3); --color-chart-4: var(--chart-4); --color-chart-5: var(--chart-5);
  --color-viz-cat-1: var(--viz-cat-1); --color-viz-cat-2: var(--viz-cat-2); --color-viz-cat-3: var(--viz-cat-3); --color-viz-cat-4: var(--viz-cat-4);
  --color-viz-cat-5: var(--viz-cat-5); --color-viz-cat-6: var(--viz-cat-6); --color-viz-cat-7: var(--viz-cat-7); --color-viz-cat-8: var(--viz-cat-8);
  --color-viz-seq-1: var(--viz-seq-1); --color-viz-seq-2: var(--viz-seq-2); --color-viz-seq-3: var(--viz-seq-3); --color-viz-seq-4: var(--viz-seq-4);
  --color-viz-seq-5: var(--viz-seq-5); --color-viz-seq-6: var(--viz-seq-6); --color-viz-seq-7: var(--viz-seq-7);
  --color-viz-sent-n2: var(--viz-sent-n2); --color-viz-sent-n1: var(--viz-sent-n1); --color-viz-sent-0: var(--viz-sent-0);
  --color-viz-sent-p1: var(--viz-sent-p1); --color-viz-sent-p2: var(--viz-sent-p2);
  --color-viz-grid: var(--viz-grid); --color-viz-axis: var(--viz-axis); --color-viz-other: var(--viz-other);

  --font-sans: var(--font-plex-sans), "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
  --font-serif: var(--font-newsreader), "Iowan Old Style", Charter, "Sitka Text", Cambria, Georgia, serif;
  --font-mono: var(--font-jetbrains-mono), ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace;

  --text-*: initial;
  --text-xs: 0.75rem; --text-xs--line-height: 1.4;     --text-sm: 0.8125rem; --text-sm--line-height: 1.45;
  --text-md: 0.9375rem; --text-md--line-height: 1.5;   --text-base: 1rem; --text-base--line-height: 1.5;
  --text-lg: 1.0625rem; --text-lg--line-height: 1.45;  --text-xl: 1.25rem; --text-xl--line-height: 1.35;
  --text-prose: clamp(1.0625rem, 1.0161rem + 0.1905vw, 1.1875rem); --text-prose--line-height: 1.6;
  --text-lead: clamp(1.1875rem, 1.0946rem + 0.381vw, 1.4375rem); --text-lead--line-height: 1.45;
  --text-quote: clamp(1.25rem, 1.1571rem + 0.381vw, 1.5rem); --text-quote--line-height: 1.4;
  --text-display-sm: clamp(1.25rem, 1.1571rem + 0.381vw, 1.5rem); --text-display-sm--line-height: 1.2; --text-display-sm--letter-spacing: -0.005em;
  --text-display-md: clamp(1.625rem, 1.3929rem + 0.9524vw, 2.25rem); --text-display-md--line-height: 1.12; --text-display-md--letter-spacing: -0.01em;
  --text-display-lg: clamp(2rem, 1.6286rem + 1.5238vw, 3rem); --text-display-lg--line-height: 1.06; --text-display-lg--letter-spacing: -0.015em;
  --text-display-xl: clamp(2.5rem, 1.85rem + 2.6667vw, 4.25rem); --text-display-xl--line-height: 1.02; --text-display-xl--letter-spacing: -0.022em;
  --text-stat: clamp(1.75rem, 1.6107rem + 0.5714vw, 2.125rem); --text-stat--line-height: 1.1; --text-stat--letter-spacing: -0.01em;
  --text-hero: clamp(3rem, 2.6286rem + 1.5238vw, 4rem); --text-hero--line-height: 1; --text-hero--letter-spacing: -0.02em;
  --tracking-kicker: 0.08em;

  --radius-sm: calc(var(--radius) - 4px); --radius-md: calc(var(--radius) - 2px); --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px); --radius-window: calc(var(--radius) + 8px);

  --shadow-*: initial;
  --shadow-sheet: 0 1px 0 color-mix(in oklab, var(--shadow-ink) 5%, transparent), 0 1px 3px color-mix(in oklab, var(--shadow-ink) 7%, transparent);
  --shadow-lift: 0 2px 0 color-mix(in oklab, var(--shadow-ink) 4%, transparent), 0 8px 20px -8px color-mix(in oklab, var(--shadow-ink) 18%, transparent);
  --shadow-float: 0 4px 12px -2px color-mix(in oklab, var(--shadow-ink) 14%, transparent), 0 2px 4px color-mix(in oklab, var(--shadow-ink) 6%, transparent);
  --shadow-overlay: 0 24px 56px -12px color-mix(in oklab, var(--shadow-ink) 28%, transparent), 0 4px 12px color-mix(in oklab, var(--shadow-ink) 10%, transparent);
  --shadow-window: inset 0 0 0 1px var(--bezel), inset 0 1px 0 oklch(1 0 0 / 0.06), 0 1px 2px oklch(0.15 0.03 250 / 0.25), 0 18px 40px -20px oklch(0.15 0.03 250 / 0.45);

  --spacing-gutter: clamp(1rem, 0.4429rem + 2.2857vw, 2.5rem);
  --spacing-stack: clamp(1.5rem, 1.1286rem + 1.5238vw, 2.5rem);
  --spacing-section: clamp(2.5rem, 1.2rem + 5.3333vw, 6rem);
  --container-measure: 66ch; --container-page: 80rem; --container-report: 74rem; --container-wide: 100rem;

  --ease-enter: cubic-bezier(0.22, 1, 0.36, 1); --ease-exit: cubic-bezier(0.55, 0, 1, 0.45);
  --ease-move: cubic-bezier(0.65, 0, 0.35, 1); --ease-emphasis: cubic-bezier(0.2, 0, 0, 1);
  --animate-arrive: arrive var(--dur-3) cubic-bezier(0.22, 1, 0.36, 1) both;
  --animate-tick: tick var(--dur-3) cubic-bezier(0.22, 1, 0.36, 1) both;
  --animate-beacon: beacon 2.4s cubic-bezier(0.65, 0, 0.35, 1) infinite;
  --animate-breathe: breathe 1.6s ease-in-out infinite;
  @keyframes arrive { from { opacity: 0; transform: translateY(-6px); } }
  @keyframes tick { from { opacity: 0; transform: translateY(55%); } }
  @keyframes beacon { 0% { box-shadow: 0 0 0 0 color-mix(in oklab, var(--world-glow) 60%, transparent); } 80%, 100% { box-shadow: 0 0 0 7px transparent; } }
  @keyframes breathe { 50% { opacity: 0.55; } }
}

/* 8. Base */
@layer base {
  *, ::before, ::after { border-color: var(--border); }
  html { text-size-adjust: 100%; font-family: var(--font-plex-sans), "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; }
  body { min-height: 100dvh; background-color: var(--background); background-image: var(--grain); color: var(--foreground);
         font-size: 1rem; line-height: 1.5; -webkit-font-smoothing: antialiased; }
  @media (min-width: 48rem) { body { font-size: 0.9375rem; } }
  h1, h2, h3, h4 { text-wrap: balance; }
  p, li, figcaption, blockquote { text-wrap: pretty; }
  :focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  [id] { scroll-margin-top: 5rem; }
  ::selection { background-color: var(--mark); color: var(--foreground); }
  ::placeholder { color: var(--muted-foreground); opacity: 1; }
  [data-surface] { background-color: var(--background); color: var(--foreground); }
  table { font-variant-numeric: tabular-nums; }
  code, kbd, samp, pre { font-family: var(--font-jetbrains-mono), ui-monospace, Menlo, Consolas, monospace; font-variant-ligatures: none; }
}

/* 9. Signature utilities */
@utility kicker { font-size: 0.75rem; line-height: 1.2; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted-foreground); }
@utility readout { font-family: var(--font-jetbrains-mono), ui-monospace, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums slashed-zero; font-variant-ligatures: none; }
@utility window {
  border-radius: calc(var(--radius) + 8px); background-color: var(--background); color: var(--foreground);
  box-shadow: inset 0 0 0 1px var(--bezel), inset 0 1px 0 oklch(1 0 0 / 0.06), 0 1px 2px oklch(0.15 0.03 250 / 0.25), 0 18px 40px -20px oklch(0.15 0.03 250 / 0.45);
}
@utility graticule { background-image: radial-gradient(circle, color-mix(in oklab, var(--foreground) 8%, transparent) 1px, transparent 1.5px); background-size: 24px 24px; }

/* 10. Print (paper·light applies automatically: dark and observatory blocks are screen-only) */
@media print {
  @page { size: A4; margin: 18mm 16mm 20mm; }
  html { font-size: 10.5pt; }
  body { background-image: none; }
  [data-print="hide"] { display: none !important; }
  figure, table, blockquote, [data-print="keep"] { break-inside: avoid; }
  h2, h3 { break-after: avoid; }
  a[data-cite]::after { content: " [" attr(data-cite) "]"; font-size: 0.85em; color: var(--muted-foreground); }
}

/* 11. Forced colors (Windows High Contrast) */
@media (forced-colors: active) {
  body { background-image: none; }
  [data-surface] { border: 1px solid CanvasText; }
  :focus-visible { outline-color: Highlight; }
}
```

---
## 4. Layout system
### 4.1 App shell: masthead top bar, no side rail
Decision: a **masthead**. The IA is shallow (two global destinations: Scenarios `/` and Settings `/settings`; everything else is reached in context), reports need the full width, and a side rail is the "admin dashboard" look we are avoiding. Masthead (56 px, 52 px below 768 px, sticky, `z-(--z-header)`, `bg-background`, double rule): logo mark + wordmark (links `/`) · breadcrumb trail (`Scenarios › Paddle at $219 › Run 3`) · right cluster: CostBadge "Today $2.14", theme button, Settings link. Below 768 px: "PWS" wordmark, the trail collapses to a back link (`‹ Paddle at $219`), right cluster = CostBadge + menu button (Sheet with Scenarios, Settings, Theme). First focusable element is "Skip to content".

### 4.2 Content widths
| Context | Width |
|---|---|
| Page container | `max-w-page` (80 rem) with `px-gutter` |
| Wizard | form column 40 rem + sticky summary 20 rem |
| Report | `max-w-report` (74 rem) = TOC 13.5 rem · article `max-w-measure` (66 ch, about 640–700 px of prose) · margin 15 rem, gaps 2.5 rem |
| Run monitor, knowledge graph | `max-w-wide` (100 rem); graph window height `calc(100dvh - 12rem)`, min 30 rem |
| Overlays | confirm dialog 28 rem, form dialog 40 rem, PersonaDrawer 30 rem, run-setup sheet 36 rem |

### 4.3 Grid
12 columns ≥ 1024 px (gap 24 px, 32 px ≥ 1280), 6 columns 768–1023 (gap 20 px), 4 columns below (gap 16 px). Compositions use **asymmetric spans** (hub overview 8/4, run monitor 7/5, graph 9/3, dashboard row 6/3/3); three equal columns only for items of one kind (templates). Report figures are `inline` (measure), `wide` (article + margin) or `full` (container) and align to the article's left edge, never page-centered.

### 4.4 Breakpoints
| Width | What changes |
|---|---|
| **390** (reference; min 360) | One column. Compact masthead + menu sheet. Hub tabs scroll inside their strip (fade masks; the page never scrolls sideways). Report TOC → "Contents" bottom sheet; sidenotes → tap-to-open footnotes. Run monitor → segmented control `Metrics · Feed · Forum · Events`. Knowledge is list-first; the graph opens full screen. PredictionTable rows become blocks; AgentTable shows Agent, Segment, Stance. Wizard footer sticks to the bottom. Coarse pointers: targets ≥ 44 px. |
| **768** md | 6-column grid. Dashboard 2 columns. MetricTiles 4-up. Report single column with a Contents dropdown. Feed stacks under charts. PersonaDrawer becomes a 30 rem sheet. |
| **1024** lg | 12 columns. Report TOC sticky left, sidenotes inline. Run monitor charts 7 + stream 5. Graph + EntityDetail side by side. |
| **1280** xl | Report three columns (TOC · article · margin with sidenotes and `§` numbers). Dashboard 3 columns, featured card spans 2. Hub overview 8/4. |
| **1536** 2xl | Observatory grows to 100 rem. Report stays at measure (column group centered). Dashboard keeps 3 columns with wider gutters (questions need width more than a 4th column). |

Tailwind's `sm` (640 px) is unused.

---
## 5. Component inventory
### 5.0 Primitives (`components/ui`, shadcn re-themed) and global states
| Primitive | Required change from shadcn defaults |
|---|---|
| Button | Variants `primary`, `secondary` (bg-secondary + border), `outline` (border-input), `ghost`, `destructive`, `link` (signal-ink, underline offset 3 px). Sizes sm 32 px / 13 px, md 40 px / 15 px, lg 48 px / 16 px; `pointer-coarse:min-h-11`. `rounded-md`, weight 500, icon 16. Loading: spinner replaces the leading icon, label stays, width locked, `aria-busy`. |
| Input, Textarea, Select | h-10, `border-input`, `bg-card`, `rounded-md`; `text-base` on touch, `text-md` from 768 px; focus = outline ring (no box-shadow ring); invalid = `border-destructive` + icon + message below; label above (text-sm 500), helper below (text-xs muted). |
| Tabs | Underline tabs: 2 px signal indicator, active label 600; strip has a bottom hairline; no pill backgrounds. |
| Dialog, AlertDialog, Sheet | Overlay `bg-scrim` (replaces `bg-black/50`); content `bg-popover rounded-xl shadow-overlay`; enter `--dur-4` scale 0.98 → 1 + fade, exit 210 ms. |
| Popover, DropdownMenu, Tooltip | `bg-popover rounded-lg shadow-float border`; tooltip delay 400 ms, text-sm, max 18 rem. |
| Table | Header `bg-muted` text-sm 600 sentence case; rows 40 px; hairline rules; hover `bg-accent`; tabular numbers. |
| Checkbox, Radio, Switch, Slider | Checked and filled states in **ink** (`foreground`), not signal: selecting is not "acting". |
| Skeleton | `bg-muted` + `motion-safe:animate-breathe`, radius of the content it stands for. |
| Global replacements | `text-white` → `*-foreground` tokens; `bg-black/50` → `bg-scrim`; `shadow-xs/sm/md/lg` → `shadow-sheet/float/overlay`; `focus-visible:ring-*` → base outline. |

| State | Treatment (applies to every component unless its spec overrides) |
|---|---|
| Hover | `bg-accent` on rows and menu items; cards `shadow-lift` + `border-strong`; links thicken underline 1 → 2 px; `--dur-2`. Never the only affordance. |
| Focus-visible | 2 px `ring` outline, 2 px offset, on everything interactive (cards, rows, canvas, chart marks). |
| Active / pressed | translateY(1 px) and one-step darker fill, `--dur-1`; cards do not move on press. |
| Selected | 2 px signal indicator (tabs, TOC) or 3 px left bar + `bg-signal-wash` (rows, lists); `aria-selected` / `aria-current`. |
| Disabled | opacity 0.45, `cursor-not-allowed`, `aria-disabled`; the reason is written next to primary actions ("Add at least one seed"). |
| Loading | skeleton after 300 ms; refetch keeps the previous render at 60% opacity (no skeleton flash). |
| Empty / Error | EmptyState / ErrorState inside the affected region only; the rest of the page keeps working. |

### 5.1 Shell and page
**AppShell** (`components/app-shell`). Skip link → Masthead (§4.1) → `<main id="main" tabIndex={-1}>` → Toaster. Owns ThemeProvider, route-change focus (focus `main`, announce the page title). States: offline strip under the masthead (`warning-wash`: "Offline. Live updates paused."); access-code mode shows only the masthead and a code form. Landmarks `header`/`main`; `aria-current="page"` in nav.

**PageHeader** (`components/page-header`). Kicker row (template · StatusPill) → `h1` question (serif `display-lg`; `display-xl` on reports) → optional dek (`lead`, ≤ 2 lines) → meta row (`readout text-sm`, middot-separated) → actions (one primary, ≤ 2 secondary, overflow menu) → bottom hairline. Title spans 8/12 columns, actions bottom-aligned right; below 768 px the primary action goes full width under the title. Loading: kicker bar 20%, title bars 80% / 55%, meta bar 40%. Questions wrap, never truncate. Inline rename: click title → textarea, Enter saves, Esc cancels.

### 5.2 Scenarios and seeds
**ScenarioCard** (`features/scenarios/components`). Paper card, `rounded-lg`, `shadow-sheet`, padding 20/24/24. Kicker (template) + StatusPill; question (serif `display-sm`, clamp 3 lines, full text in `title`); running strip (N-cell round bar in world + `R07/12 · ~3 min`); footer readout: runs · last activity · CostBadge. **Featured** size (spans 2 columns ≥ 1280) adds the headline finding ("Likely 23–31% intent among club players") and a sparkline. States: hover lift and −1 px; failed → footer "Run 3 failed · Resume" in destructive-ink; draft → kicker "Draft", footer "2 seeds · Continue setup". A11y: stretched-link pattern (one `<a>`), overflow menu (Duplicate, Rename, Delete → AlertDialog) is a sibling button.

**TemplateCard**. Icon 20 (world-ink), name (sans 600 `text-lg`), question shape in serif italic ("How will X react to P at $Y?"), default events as readout chips. On `/` it links to `/scenarios/new?template=launch-pricing`; in the wizard it is a radio card (`role="radio"` in a `radiogroup`, arrow keys move) and selected = 2 px signal border + `bg-signal-wash` + check badge.

**Stepper + ScenarioWizard** (`components/stepper`, `features/scenarios`). Markers 24 px: complete (ink disc + check), current (2 px signal ring, label 600), upcoming (`border-strong` ring, muted label), error (destructive ring + "!"). Completed steps are links; future steps are not. Sticky footer (`bg-card`, top hairline): Back (ghost) · Save draft (secondary) · primary named for the next step ("Next: Seeds", "Create scenario"); when disabled, the reason sits to its left. Autosave (800 ms debounce) → readout "Saved · 12:41". Leaving with unsaved edits → inline confirm in the footer. A11y: `nav aria-label="Steps"` with `aria-current="step"`; on step change focus the step heading.

**SeedDropzone**. Tabs Upload · Link · Paste text. Upload well: `bg-muted`, `rounded-lg`, 1 px dashed `border-strong` (the product's only dashed line: "drop here" is a convention), icon 32, "Drop PDF, DOCX, TXT or MD, up to 4 MB each", "Browse files" button. Drag-over: 2 px solid signal border + `bg-signal-wash` + "Release to add 3 files". Link: URL field + Fetch; errors name the fix (private address blocked, 10 s timeout, over 5 MB, unsupported type). Paste: title + textarea (≥ 6 rows) + word count. A11y: the well is a `<button>`; drag-and-drop is never the only path.

**SeedList**. 48 px rows: type icon, title, source readout (domain or size), status Queued (muted) · Reading (spinner, world-ink) · Ready (check, "2,340 words") · Failed (x, destructive, reason + Retry). Actions: Preview (read-only sheet, serif prose), Remove (inline confirm). Empty: "No seeds yet. Seeds are the facts your world starts from: product sheets, press releases, community threads." Status changes are announced politely.

### 5.3 Knowledge and world
**EntityGraph** (`features/knowledge/components`, canvas 2D at `devicePixelRatio`). Inside an ObservatoryWindow with graticule. Nodes: shape by type family (§3.9), radius 4–14 px ∝ √salience, fill by **Color by**: Salience (default, `viz-seq-3…7`) or Type (`viz-cat-1…6` plus shape: composite encoding, legend always shown). The subject entity: signal fill, 2 px foreground ring, permanent label (the single vermilion star). Edges 1 px `viz-axis` at 40%; the hovered or selected neighborhood 1.5 px `world-glow`. Labels (Plex 12 px with a 3 px halo in the window color): top 12 by salience + hovered + selected + neighbors. Interactions: hover highlights a node and neighbors (others 25%), click selects, drag pins (double-click unpins), wheel/pinch zoom 0.25–4×. Toolbar: search combobox, Color by, type toggles (with glyphs), zoom −/+, Fit, List view. Budget 2,000 nodes (else top 2,000 by salience + notice). Loading: "Mapping 214 entities…" over the graticule; empty: "Nothing mapped yet. Extract knowledge from your seeds to see who and what this world knows." + Extract knowledge; error: "Couldn't draw the graph. The entity list below still works." + Retry. A11y in §9.3; EntityList is always rendered below as the equivalent.

**EntityDetail**. Observatory side panel 22 rem (bottom sheet below 1024 px): kicker (glyph + type), name (serif `display-sm`), aliases (readout), salience meter, description; Facts (serif italic quote + source seed + Open seed); Relations grouped by verb (click selects that node); mention count. Actions: Center, Pin, Copy name. Empty: "Select an entity to see what the world knows about it."

**SegmentBar** (`components/charts`). 100% horizontal stacked bar (28 px; 10 px compact), slots in order, 2 px surface gaps, 4 px radius on the outer ends only. A label sits inside a segment only if "Name 34%" fits with 8 px padding; otherwise it moves to the legend row (rect swatch + name + share). Hover/focus: tooltip (name, share, agents, one-line description) + lift; click toggles a segment filter (`aria-pressed`). Editable variant (wizard, "Edit segments"): drag handles between segments, keyboard ←/→ 1%, Shift 5%, total locked at 100%, minimum 3%. Each segment is a button labelled "Club players, 34 percent, 20 agents".

**AgentTable** (`features/world/components`). TanStack Table, virtualized from 100 rows, sticky `bg-muted` header. Columns: Agent (avatar 28 + name + readout @handle), Segment (SegmentChip), Age, Region, Influence (nano ·, micro ··, macro ···), Activity (mini bar), Stance (sentiment micro-meter + intent %, "after Run N" chosen in the toolbar), Price sensitivity (1–5 dots). Toolbar: search, segment chips, influence, run selector, columns, Export CSV. Click or Enter opens PersonaDrawer; selected row = 3 px signal bar + `bg-signal-wash`. Filtered empty: "No agents match these filters." + Clear filters; loading: 8 skeleton rows. `aria-sort` on sortable headers.

**AgentCard** + **AgentAvatar**. Avatar: initials on the segment color mixed 18% into `card`, 2 px ring in the segment color (no photos, no generated faces). Card: avatar 40, name, @handle, SegmentChip, one-line bio, stance mini; selected = 3 px signal bar + wash.

**PersonaDrawer**. Right sheet 30 rem (full screen below 768 px), paper, world kicker "SIMULATED AGENT". Identity (avatar 56, serif name, handle, segment, influence) · Bio (serif prose) · Attributes grid (readout labels: age, region, income band, platform mix bar, activity, five labelled OCEAN mini bars) · Voice · "What would change my mind" (method Callout) · Stance by run (sentiment and intent sparklines) · 3 recent posts. Actions: Interview this agent (primary), Copy profile. Esc closes; focus returns to the row.

### 5.4 Run monitor
**RunProgressHeader** (`features/runs/components`, sticky inside the run window). Kicker `RUN 03 · "$219 baseline" · Launch & pricing`; StatusPill; readouts: round ticker `R07/12` (mono 500 `text-xl`, rolling digits), "Day 7 of 12", "~3 min left", "31 active", CostBadge with cap meter. Progress: N cells with 2 px gaps (done `world`, current `world-glow` breathing, upcoming `muted`) with event flags above (◆ fired, ◇ scheduled). Controls: Pause (secondary), Cancel (outline destructive → inline confirm), Resume (primary when paused or failed), Write report (primary when complete, replaces the controls). States: queued "Waiting for a worker, usually under a minute"; partial (warning) "Stopped after Day 9: cost cap reached. Results so far are kept."; failed (destructive) with Resume + View log; cancelled. Round completion is announced politely; no keyboard shortcuts for Pause or Cancel.

**MetricTile** (dataviz stat-tile contract). Label (sentence case, text-sm 500 muted) · value (`text-stat`, proportional figures) · delta vs previous day (signed, ▲/▼; positive-ink or negative-ink only when direction has a meaning, ink otherwise; "pts" for percentage points) · 12-point sparkline (`viz-other`, current point world) · base ("of 60 agents"). Click scrolls to and highlights the related chart. Refetch crossfades (`--dur-fade`). Empty "—" + "Starts after Day 1"; error "—" + warning icon tooltip.

**LiveFeed** (`features/runs/components`). Observatory panel: tabs Feed · Forum with counts; filter row (segment chips, day range, sentiment bins, Event reactions only); Follow live switch. Virtualized; posts insert in batches only when following and scrolled to the top, otherwise a world pill "↑ 12 new posts". **PostCard·Feed**: avatar 32, name, readout @handle, SegmentChip, influence glyph, readout sim time; text (sans `text-md`, ≤ 280 chars); quote embed (compact nested card, left hairline); footer: sentiment micro-meter (40 px centered track + signed readout "−0.42"), replies, reposts, likes. Event posts get the kicker "◆ EVENT · Price reveal" in signal-ink. **PostCard·Forum**: community kicker ("Forum › Gear Talk"), title (sans 600 `text-lg`), body (≤ 800 chars, clamped at 5 lines + Read more), score; replies nest on 1 px `border-strong` rails, 16 px per level (12 px mobile), depth 3 inline (2 on mobile), then "Continue thread →" opens a thread sheet. States: before Day 1 "The world is quiet. Posts appear after Day 1, usually within a minute."; filtered empty "No posts match these filters." + Clear; error "Live updates paused. Retrying in 5 s." (existing posts stay) + Retry now. `role="feed"`, keys in §9.3.

**EventTimeline**. Axis Day 1…N; ◇ scheduled, ◆ fired (signal), playhead `world-glow`. Clicking a fired event filters LiveFeed to its reactions (posts within 2 days mentioning its topics) and annotates the charts. Editor variant (run-setup sheet): add event (Launch post · Price reveal · Competitor reaction · Custom), day, content, variant fields (price), drag along the axis (keyboard ←/→ one day); ≤ 10 events, one per type per day.

**LogDrawer**. Docked at the window bottom (`z-(--z-drawer)`); collapsed 40 px bar "Log · 2 warnings" + latest line; expands to 40 vh (resizable to 70 vh). Lines (readout text-xs): clock time `14:32:05.120`, level (INFO muted, WARN warning-ink + icon, ERROR negative-ink + icon), phase `R07 B2/3`, message, expandable JSON. Filters: level, phase, search; Copy log; auto-scroll toggle. `role="log"` with no live announcements, except ERROR lines once in a polite region.

### 5.5 Charts (all inside ChartFigure; rules in §7)
- **TrajectoryChart**: one line per series across days; x domain fixed to Day 1…N from the start (no rescaling per round). One series = `foreground` on paper, `world-glow` in the observatory; by segment ≤ 4 lines with end labels + legend (more → small multiples); by variant = emphasis (focused variant signal, others `viz-other`, end labels). Event annotations: `viz-axis` hairline + ink flag label; live playhead `world-glow`; optional uncertainty band (10% wash). Crosshair + one tooltip for all series. Heights 280 (monitor), 320 (report), 120 (compact).
- **DistributionChart**: sentiment, or any 5-point ordered scale, as diverging stacked bars centered on a zero line (the neutral bin straddles it); `vertical` (per day) or `horizontal` (per segment or question); 5-swatch legend with bin ranges; tooltip shows counts and percentages.
- **ShareOfVoiceChart**: horizontal bars of brand-mention share for the selected day; subject = signal, competitors = `viz-other`, "Unbranded" = `viz-grid` with a hairline; name left, value at the bar tip; Trend toggle → TrajectoryChart in emphasis form. Base line: "Share of 214 posts mentioning any brand, Day 7".

### 5.6 Report
**ReportLayout** (`features/reports/components`). Grid TOC · article · margin (§4.2). Header: kicker "REPORT · LAUNCH & PRICING · SIMULATED", `h1` question (`display-xl`), dek (`lead`: the one-sentence answer), byline readout ("60 agents · 12 days · 2 runs · $1.96 · Oct 18, 2026"), actions Export (Markdown; Print or save as PDF) + Compare. Sections: readout number `§3` hanging in the left margin (≥ 1280), `h2` `display-md`, prose `max-w-measure`, numbered sidenotes (superscripts in signal-ink; notes in the margin ≥ 1280, footnotes below). **TOC**: numbered list with scrollspy; current item = 2 px signal rule + foreground; collapses to a Contents dropdown (768–1023) or bottom sheet (< 768).

**PredictionTable**. Columns: Prediction (serif statement) · Estimate (sans 600 value + readout range "23–31%") · Likelihood (4-dot meter ●●●○ + calibrated word, §8.4) · Basis (short text + section link) · Δ vs baseline (comparison only). Low-confidence rows carry a warning icon and "Treat as directional". Below 768 px each row is a stacked block.

**QuoteCard**. Blockquote with a hanging open-quote (muted serif), `text-quote` italic, attribution row: avatar 24, name, SegmentChip, readout "Day 5 · Forum › Gear Talk", sentiment micro-meter, "View post →" (opens the post in its thread). Variants: inline (measure) and pull (wide, top and bottom hairlines). Kicker "SIMULATED AGENT" (world-ink, text-xs). Only quotes that passed citation validation render; a missing post shows "Post unavailable" and no text.

**ChartFigure** (`components/charts/chart-figure.tsx`). `<figure data-chart>`: readout label "Fig. 3", title (sans 600 `text-lg`, states the finding), subtitle (text-sm muted: what is plotted, units), chart, legend (≥ 2 series), figcaption (takeaway or limitation), source readout ("Run 3 · Days 1–12 · n = 60"), toolbar: Table view, Download CSV. Sizes inline · wide · full.

**Callout**. Variants: insight (3 px signal rule + `signal-wash`), risk (warning rule + `warning-wash` + triangle-alert), method (world rule + `world-wash`, "How we got this"), limitation (`border-strong` rule, no wash). Sans title + body. At most one per section.

**ComparisonTable**. Rows = metrics, columns = variants (header: letter badge A–D + label "B · $219" + status + n). Cells: value + readout range; best in row = 2 px signal underline + visually hidden "best"; Δ vs baseline readout with ▲/▼ colored by good/bad. First column sticky; horizontal scroll stays inside the table container. A Focus selector drives the emphasized variant in the charts below.

### 5.7 Interviews
**InterviewChat** (`features/interviews/components`). An editorial Q&A transcript, not chat bubbles. Header: expanded AgentCard + context chips ("State after Run 3 · Day 12", "Sentiment +0.30", "Intent 41%"). Turns: YOU (kicker, sans `text-md`); agent (kicker "@dinkdana · SIMULATED" in world-ink, serif `text-prose`, 2 px world left rule). Streaming: block caret, Stop button, completion announced once. Composer: autosize textarea (1–6 lines), Enter sends, Shift+Enter breaks, suggestion chips. Empty: suggestions + "Answers come from this agent's simulated memory and persona. Treat them as hypotheses, not quotes from real people." Error under the turn: "No answer this time." + Retry; cost cap reached → risk Callout.

**PanelBuilder**. Question cards (drag handle plus Move up/down buttons): type (Scale 1–5 · Yes/No · Choice · Open · Price sensitivity), prompt, options or scale labels; price sensitivity asks for floor, ceiling and step. Audience: all agents · chosen segments · n per segment. Estimate readout "≈ 240 answers · ~$0.31 · ~1 min"; Run panel (primary). Starter sets: Price check, Message reaction, Purchase intent. Validation inline per card.

**PanelResults**. Per question: prompt (serif), base n, chart by type: scale → horizontal DistributionChart by segment; yes/no → two-part bar per segment (yes `world`, no `viz-other`, labels inside); choice → sorted horizontal bars in `world` (one series); open → top themes as bars + 3 QuoteCards each; price sensitivity → PriceSensitivityChart + table of OPP, IPP, PMC, PME. Toggle All agents · By segment; Export CSV.

### 5.8 Feedback and utility (`components/`)
- **CostBadge**: readout pill "$0.84" (runs add "/ $10.00" and a 40 px meter): below 80% of cap ink; 80–99% warning-ink + triangle-alert; ≥ 100% destructive + "Cap reached". Tooltip breakdown (agent turns, analysis, report; tokens in/out). Variants: today (masthead), scenario total, live run. `aria-label` spells amounts out.
- **StatusPill**: h-6, `rounded-full`, px-2, text-xs 500, icon + label on a wash. draft (circle-dashed, muted, "Draft") · reading seeds / mapping knowledge / building world (spinning loader, world, the verb) · ready (circle-dot, world, "World ready") · queued (clock, muted) · running (beacon dot, world-glow, "Running") · paused (pause, warning) · complete (check, ink, "Complete") · partial (circle-half, warning, "Partial") · failed (x, destructive) · cancelled (ban, muted).
- **EmptyState**: optional icon 32 (stroke 1.25, muted), one serif line (`display-sm`), one sans sentence (muted), one primary action + optional link; observatory variant sits on the graticule. Copy formula in §8.5.
- **ErrorState**: inline (region) or page. Icon (circle-x, destructive), title (what happened), body (why, and what to do), actions (Retry; "View log" or "Back to scenario"), "Technical details" disclosure (readout, copyable, request id). No stack traces by default.
- **Toast** (sonner): bottom-right from 768 px, top-center below; `bg-popover rounded-xl shadow-float`; icon + one line + optional action (Undo, View); auto-dismiss 5 s, errors persist; max 3; never takes focus; `aria-live` polite (errors assertive).
- **ConfirmInline / ConfirmDialog**: never `window.confirm`. Inline (in-context, recoverable: Cancel run, Remove seed, Discard draft): the trigger is replaced in place by "Cancel this run? Days 1–7 are kept. [Keep running] [Cancel run]"; focus goes to the safe button; Esc = safe; reverts after 10 s idle. Dialog (irreversible deletes): "Delete this scenario?" + consequence ("Deletes 3 runs, 2 reports and 4 interviews. This can't be undone.") + "I understand" checkbox + destructive button named by outcome ("Delete scenario"); "Keep scenario" focused by default.
- **ThemeToggle**: radiogroup System · Light · Dark (icons + labels) in the masthead menu; `role="radiogroup" aria-label="Theme"`; persisted by next-themes, no transition flash.
- **ObservatoryWindow** / **SegmentChip**: window = `data-surface="observatory"` + `window` (+ `graticule`), header slot, `bleed` below 768 px. Chip = 8 px swatch (rect next to bars, circle next to agents) + name (+ share) in foreground; text never wears the data color.

---
## 6. Page specs
Wireframe conventions: `┌┐` paper, `╭╮` observatory glass, `═` masthead double rule, `◎` logo, `◐` theme, `■` segment swatch, `◍` agent avatar, `[ ]` controls, `▌` current item. Desktop frames are drawn at 1280–1440 px, mobile at 390 px.

### 6.1 `/` Scenario dashboard (desktop + mobile)
```text
┌────────────────────────────────────────────────────────────┐  ┌────────────────────────────┐
│ ◎ Parallel World Simulator              $2.14  ◐  Settings │  │ ◎ PWS            $2.14   ≡ │
╞════════════════════════════════════════════════════════════╡  ╞════════════════════════════╡
│ YOUR SCENARIOS                                             │  │ YOUR SCENARIOS             │
│ Ask the world a question.               [ + New scenario ] │  │ Ask the world a question.  │
│ 4 scenarios · 9 runs · $11.42 this month                   │  │ [ + New scenario       ]   │
│ ┌──────────────────────────┐ ┌────────────┐ ┌────────────┐ │  │ ┌────────────────────────┐ │
│ │ LAUNCH & PRICING         │ │ MESSAGE    │ │ PR/CRISIS  │ │  │ │ LAUNCH        ● R07/12 │ │
│ │ ● Running · R07/12       │ │ ✓ Complete │ │ ○ Draft    │ │  │ │ How will the pickle-   │ │
│ │ How will the pickleball  │ │ Which tag- │ │ If the re- │ │  │ │ ball community react…  │ │
│ │ community react to our   │ │ line lands │ │ call note  │ │  │ │ [■][■][■][■][■][▣][ ]… │ │
│ │ new paddle at $219?      │ │ better?    │ │ leaks…     │ │  │ └────────────────────────┘ │
│ │ [■][■][■][■][■][▣][ ]…   │ │            │ │            │ │  │ ┌────────────────────────┐ │
│ │ Likely 23–31% intent ⌁   │ │ 3 runs     │ │ 2 seeds    │ │  │ │ MESSAGE     ✓ Complete │ │
│ │ 2 runs · $1.96 · 2m ago  │ │ $4.10      │ │ Oct 12     │ │  │ │ Which tagline lands…   │ │
│ └──────────────────────────┘ └────────────┘ └────────────┘ │  │ └────────────────────────┘ │
│ START FROM A TEMPLATE                           View all → │  │ TEMPLATES                  │
│ [Launch & pricing] [Message test] [PR / crisis] [+4]       │  │ [Launch] [Message] [PR]    │
└────────────────────────────────────────────────────────────┘  │ [Competitor] [Custom] +2   │
                                                                └────────────────────────────┘
```
- Header: kicker, serif line "Ask the world a question.", stats readout, one primary action. Grid: the running or most recently active scenario is the **featured** card (2 columns ≥ 1280); others sorted by last activity. Templates gallery below (7 including Custom). Running cards poll every 3 s, only while something runs.
- Loading: header renders at once; 3 card skeletons (kicker 30%, title 90% / 60%, meta 40%). Templates are static.
- Empty: "Nothing simulated yet." / "Start with a question about a launch, a price, a message or a moment you're worried about. A first run takes about 10 minutes and a few dollars." / **New scenario**; templates move directly under it.

### 6.2 `/scenarios/new` wizard (desktop step 1 + mobile step 2)
```text
┌────────────────────────────────────────────────────────────┐  ┌────────────────────────────┐
│ ◎ PWS   Scenarios › New scenario        $2.14  ◐  Settings │  │ ‹ New scenario   $2.14   ≡ │
╞════════════════════════════════════════════════════════════╡  ╞════════════════════════════╡
│ ① Question & template ──── ② Seeds ──── ③ Population       │  │ STEP 2 OF 3 · SEEDS        │
│ ┌──────────────────────────────────┐ ┌───────────────────┐ │  │ ■■■■■■■■■■■■■■■■□□□□□□□□□□ │
│ │ What do you want to find out?    │ │ THIS SCENARIO     │ │  │ [Upload]  Link  Paste text │
│ │ ┌──────────────────────────────┐ │ │ How will the      │ │  │ ╭┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄╮ │
│ │ │ How will the pickleball      │ │ │ pickleball…       │ │  │ ┆ Drop PDF · DOCX · TXT  ┆ │
│ │ │ community react to our new   │ │ │ Launch & pricing  │ │  │ ┆ MD · 4 MB · Browse     ┆ │
│ │ │ paddle at $219?              │ │ │ Seeds   —         │ │  │ ╰┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄╯ │
│ │ └──────────────────────────────┘ │ │ Agents  80 · 8 d  │ │  │ ▤ paddle-spec.pdf ✓ 2,340w │
│ │ Try: “Which tagline lands…”      │ │ ≈ $2.40 · ~9 min  │ │  │ ⊕ example.com/launch   ◌   │
│ │ TEMPLATE                         │ │ Saved · 12:41     │ │  │ ✎ Pasted note      ✓ 412w  │
│ │ (●) Launch & pricing             │ └───────────────────┘ │  │                            │
│ │ ( ) Message test  ( ) PR/crisis  │                       │  │ Summary · ≈ $2.40        ▴ │
│ └──────────────────────────────────┘                       │  ├────────────────────────────┤
├────────────────────────────────────────────────────────────┤  │ [Back]  [Next: Population] │
│ [ Back ]                 [ Save draft ]  [ Next: Seeds → ] │  └────────────────────────────┘
└────────────────────────────────────────────────────────────┘                                
```
- Step 1, Question & template: serif question field (`text-lead`, 20–300 characters, required), example chips, 7 template radio cards (a template pre-fills default events and report emphasis, shown in the summary).
- Step 2, Seeds: SeedDropzone + SeedList. Optional; with no seeds the summary shows a warning note "No seeds: the world will rely on general knowledge."
- Step 3, Population: Agents 20–300 (default 80, step 10), First run preset (`standard` preselected, §11.1); Segments "Let the simulator propose segments (recommended)" or "Define my own" (name, share, description; editable SegmentBar; must total 100%); Advanced (collapsed): activity level, random seed. Live estimate "≈ $2.40 · ~9 min · group cap $10.00"; over the cap → warning and Create disabled with the reason.
- Create → hub, toast "Scenario created. Reading 3 seeds…". Draft restore: "Restored your draft from 12:41 · Start over". Errors stay inline per field; a failed create shows ErrorState in the footer and keeps the form.

### 6.3 `/scenarios/[id]` scenario hub
Overview tab (desktop):
```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ◎ Parallel World Simulator   Scenarios › Paddle at $219           Today $2.14   ◐   Settings │
╞══════════════════════════════════════════════════════════════════════════════════════════════╡
│ LAUNCH & PRICING · ● World ready                                                             │
│ How will the pickleball community react                                 [ Start run ]  [ ⋯ ] │
│ to our new paddle at $219?                                                                   │
│ 3 seeds · 214 entities · 60 agents in 6 segments · 2 runs · $1.96 · created Oct 14           │
│ Overview   Knowledge   World   Runs   Reports   Interviews                                   │
│ ━━━━━━━━──────────────────────────────────────────────────────────────────────────────────── │
│ ┌─ LATEST REPORT ──────────────────────────────────────────┐ ┌─ PIPELINE ──────────────────┐ │
│ │ “Curious but price-wary.”                                │ │ ✓ Seeds                   3 │ │
│ │ Intent likely 23–31% (club players) · sentiment +0.12    │ │ ✓ Knowledge             214 │ │
│ │ Recreational players stall at $219; coaches persuadable. │ │ ✓ World           60 agents │ │
│ │ [ Read report → ]                        Oct 18 · 2 runs │ │ ● Runs                    2 │ │
│ └──────────────────────────────────────────────────────────┘ │ Next: run a panel survey →  │ │
│                                                              └─────────────────────────────┘ │
│ SEGMENTS  ▇▇▇▇▇▇▇▇▇▇▇▏▇▇▇▇▇▇▇▇▇▏▇▇▇▇▇▏▇▇▇▇▏▇▇▇▏▇▇   Club 34% · Rec 28% · Coaches 14% · +3    │
│ RECENT RUNS   Run 2 · “$219 baseline” · ✓ Complete · 12 days · $0.98 · Oct 18         Open → │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```
Knowledge tab (desktop):
```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ Overview   Knowledge   World   Runs   Reports   Interviews                                   │
│            ━━━━━━━━━──────────────────────────────────────────────────────────────────────── │
│ ╭─ OBSERVATORY ────────────────────────────────────────────────────────────────────────────╮ │
│ │ [⌕ Search entities]  Color by (● Salience ○ Type)  ● ■ ◆ ▲ ⬢ ○   − + Fit   List view     │ │
│ │            ·             ·            ■        ·   │ PRODUCT ◆                           │ │
│ │     ·            ■─────────◆  ← subject (signal)   │ Paddle X                            │ │
│ │         ·       /          \        ·      ⬢       │ salience ▮▮▮▮▯ · 14 links           │ │
│ │     ▲─────────●              ●────────■         ·  │ FACTS                               │ │
│ │           ·         ·     ▲         ·     ●        │ “MSRP $219, carbon face”            │ │
│ │     graticule: static dots every 24 px             │ spec sheet p.2 · Open               │ │
│ ╰──────────────────────────────────────────────────────────────────────────────────────────╯ │
│ ENTITIES (214)   [Type ▾]  [Sort: salience ▾]                                     Export CSV │
│ ◆ Paddle X · product · 31 mentions · 14 relations                                            │
│ ■ Rival Co · brand · 22 mentions · 9 relations                                               │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```
Mobile: Overview · Knowledge (list-first) · World:
```text
┌────────────────────────────┐  ┌────────────────────────────┐  ┌────────────────────────────┐
│ ‹ Scenarios      $2.14   ≡ │  │ ‹ Paddle at $219 $2.14   ≡ │  │ ‹ Paddle at $219 $2.14   ≡ │
╞════════════════════════════╡  ╞════════════════════════════╡  ╞════════════════════════════╡
│ LAUNCH · ● World ready     │  │ Overview  Knowledge  Wo›   │  │ …  World  Runs  Reports    │
│ How will the pickleball    │  │           ━━━━━━━━━        │  │    ━━━━━                   │
│ community react to our     │  │ [⌕ Search entities     ]   │  │ ▇▇▇▇▇▏▇▇▇▇▏▇▇▇▏▇▇▏▇▏▇      │
│ new paddle at $219?        │  │ [ Open graph ⤢         ]   │  │ Club 34% · Rec 28% · +4    │
│ [ Start run            ]   │  │ ◆ Paddle X · product       │  │ AGENTS (60)   [Filter]     │
│ Overview  Knowledge  Wo›   │  │ ■ Rival Co · brand         │  │ ◍ Dana Ruiz  ■ Club        │
│ ━━━━━━━━                   │  │ ● Coach Ana · person       │  │   ──▮─ +0.30               │
│ ┌────────────────────────┐ │  │ ⬢ Gear Talk · community    │  │ ◍ Lee Park   ■ Rec         │
│ │ “Curious but price-    │ │  │ ▲ Spring Open · event      │  │   ─▮── −0.20               │
│ │ wary.” Intent 23–31%   │ │  │ Tap → detail sheet         │  │ Tap row → profile          │
│ │ Read report →          │ │  └────────────────────────────┘  └────────────────────────────┘
│ └────────────────────────┘ │                                                                
│ ✓ Seeds 3  ✓ World 60      │                                                                
└────────────────────────────┘                                                                
```
- Tabs are URL state (`?tab=knowledge`) so they deep-link and restore scroll. The PageHeader primary action follows the pipeline: Add seeds → Extract knowledge → Build world → Start run → Read latest report.
- **Overview** 8/4: latest report (or the next-step card) + pipeline checklist; SegmentBar; recent runs. **Knowledge** 9/3: graph window + EntityDetail; EntityList table below. **World**: SegmentBar + 3-up segment cards (share, description, baseline awareness/sentiment/intent) + diversity stat row (age span, regions, influence tiers, contrarian share) + AgentTable; "Edit segments" opens a sheet → Rebuild world with ConfirmInline "Rebuilding replaces all 60 agents. Existing runs keep their own copies." **Runs**: table (variant, StatusPill, days, agents, cost, started, duration) + New run → run-setup sheet (variant label, days, cost cap, EventTimeline editor, Start run). **Reports**: report cards + Compare runs (pick 2–4 completed runs → Write comparison report). **Interviews**: chats and panels with run, agent or n, date.
- Loading: PageHeader skeleton and tab strip at once; graph shows graticule + "Mapping…"; tables 8 skeleton rows.
- Empty per tab: Knowledge (EntityGraph empty copy); World "No world yet. Build one from your seeds: about 80 agents in 4–8 segments, ready in about 2 minutes." + Build world; Runs "No runs yet. A run lets the world talk for 8 days and measures what changes." + Start run; Reports "Reports appear after a run completes."; Interviews "Ask one agent why, or survey a panel." + Interview agents.

### 6.4 `/runs/[groupId]` live run monitor
```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ◎ Parallel World Simulator   Scenarios › Paddle at $219 › Run 3   Today $2.14   ◐   Settings │
╞══════════════════════════════════════════════════════════════════════════════════════════════╡
│ ╭─ OBSERVATORY ────────────────────────────────────────────────────────────────────────────╮ │
│ │ RUN 03 · “$219 baseline” · LAUNCH & PRICING                                    ● Running │ │
│ │ R07/12   Day 7 of 12   ~3 min   31 active   $0.84/$5.00 ▮▮▯▯▯      [ Pause ]  [ Cancel ] │ │
│ │   ◆D1 Launch      ◆D3 Price reveal   ◇D5 Competitor                                      │ │
│ │ [■][■][■][■][■][■][▣][ ][ ][ ][ ][ ]                                                     │ │
│ ├──────────────────────────────────────────────────────────────────────────────────────────┤ │
│ │ Awareness   Sentiment    Intent     Share of voice     LIVE  Feed 412 │ Forum 96         │ │
│ │ 41% ▲6pts   +0.18 ▼0.04  23% ▲3pts  38% ▲2pts          [Segments ▾] [Day ▾]  ● Follow    │ │
│ │ ┌─ Fig · Awareness by segment ───────────────────────┐ ┌───────────────────────────────┐ │ │
│ │ │ 100%┤                                              │ │ ◍ @rallyqueen · ■ Rec         │ │ │
│ │ │     │          ╭────────── Club 58%                │ │ “219 is steep but the         │ │ │
│ │ │     │     ╭────╯   ╭─────── Rec 37%                │ │ spin is real.”                │ │ │
│ │ │   0%┼─────┴──────────┴───┬───── Day                │ │ ──▮── −0.30   4  2  9         │ │ │
│ │ │     D1    ┆D3          D7 (playhead)               │ │ Day 7 · 09:40                 │ │ │
│ │ └────────────────────────────────────────────────────┘ └───────────────────────────────┘ │ │
│ │ ┌─ Sentiment bins ────────┐ ┌─ Share of voice ───────┐ ┌───────────────────────────────┐ │ │
│ │ │ ▁▃▅▆ + above the zero   │ │ Paddle X ▇▇▇▇▇▇ 38%    │ │ ◆ EVENT · Price reveal        │ │ │
│ │ │ ──────────── line       │ │ Rival Co ▇▇▇▇ 24%      │ │ @paddlex: “$219, ships…”      │ │ │
│ │ │ ▔▀▀▔ − below            │ │ Unbrand. ▇▇ 11%        │ └───────────────────────────────┘ │ │
│ │ └─────────────────────────┘ └────────────────────────┘         [ ↑ 12 new posts ]        │ │
│ ├──────────────────────────────────────────────────────────────────────────────────────────┤ │
│ │ ▤ Log · 2 warnings · 14:32:05 R07 B2/3 complete                                        ▴ │ │
│ ╰──────────────────────────────────────────────────────────────────────────────────────────╯ │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```
Mobile: Metrics · Feed · Events:
```text
┌────────────────────────────┐  ┌────────────────────────────┐  ┌────────────────────────────┐
│ ‹ Run 3          $2.14   ≡ │  │ ‹ Run 3          $2.14   ≡ │  │ ‹ Run 3          $2.14   ≡ │
╞════════════════════════════╡  ╞════════════════════════════╡  ╞════════════════════════════╡
│ ┌────────────────────────┐ │  │ ● R07/12 · $0.84           │  │ ● R07/12 · $0.84           │
│ │ ● Running   R07/12     │ │  │ Metrics  Feed  Forum  Ev›  │  │ …  Forum  Events           │
│ │ Day 7 · ~3 min · $0.84 │ │  │          ━━━━              │  │          ━━━━━━            │
│ │ [■][■][■][■][■][■][▣]… │ │  │ [Segments ▾]  ● Follow     │  │ D1 ◆ Launch post           │
│ │ [ Pause ]  [ Cancel ]  │ │  │ ┌────────────────────────┐ │  │ D3 ◆ Price reveal          │
│ └────────────────────────┘ │  │ │ ◍ @rallyqueen ■ Rec    │ │  │ D5 ◇ Competitor reply      │
│ Metrics  Feed  Forum  Ev›  │  │ │ “219 is steep but…”    │ │  │                            │
│ ━━━━━━━                    │  │ │ ──▮── −0.30  Day 7     │ │  │ ▤ Log (sheet) · 2 warn.    │
│ 41% Aware   +0.18 Sent.    │  │ └────────────────────────┘ │  │ 14:32:05 R07 B2/3 ✓        │
│ ▲6pts       ▼0.04          │  │    [ ↑ 12 new posts ]      │  └────────────────────────────┘
│ 23% Intent  38% SoV        │  └────────────────────────────┘                                
│ [ chart, full width ]      │                                                                
└────────────────────────────┘                                                                
```
- One observatory window (12–16 px paper margin on desktop, edge to edge on mobile). RunProgressHeader sticky; zones ≥ 1024: metrics and charts 7 columns, live stream 5; LogDrawer docked at the bottom. Mobile uses the segmented control; the header compresses to status, ticker, cost and controls.
- Polling: every 2 s while running, 10 s while paused, paused while `document.hidden`, stopped on terminal states. Each poll applies as one batch (round-tick choreography, §3.8). Stream filters scope the stream only; charts use legend toggles.
- Loading: header skeleton, 4 tile skeletons, 3 post skeletons on the glass. Before Day 1: tiles "—" ("Starts after Day 1"), stream "The world is quiet…", charts show the fixed axis with the caption "Waiting for Day 1".
- Terminal: complete → Write report (primary) + summary chips; failed → ErrorState in the header + Resume; partial → risk Callout above the charts.

### 6.5 `/reports/[id]` editorial report
```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ◎ Parallel World Simulator   Scenarios › Paddle at $219 › Report                ◐   Settings │
╞══════════════════════════════════════════════════════════════════════════════════════════════╡
│                     REPORT · LAUNCH & PRICING · SIMULATED           [ Export ▾ ] [ Compare ] │
│                     How will the pickleball community react                                  │
│                     to our new paddle at $219?                                               │
│                     Curious but price-wary: intent likely 23–31%, led by club players.       │
│                     60 agents · 12 days · 2 runs · $1.96 · Oct 18, 2026                      │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ CONTENTS            §1  Executive summary                                                    │
│ §1 Summary      ▌   Serif prose, 19 px, 66-character measure, line                           │
│ §2 Predictions      height 1.6. Sidenote marker in signal-ink.¹           ¹ Day 5 · Forum ›  │
│ §3 Timeline                                                                 Gear Talk · View │
│ §4 Segments         §2  Headline predictions                                post →           │
│ §5 Price            Prediction             Estimate     Likelihood                           │
│ §6 Narratives       Intent, club players   27% 23–31    ●●●○ Likely                          │
│ §7 Competition      Sentiment, all         +0.12 ±0.08  ●●○○ Uncertain    Ranges are 80%     │
│ §8 Risks                                                                  intervals across   │
│ §9 Actions          §3  How the conversation evolved                      runs and agents.   │
│ §10 Method          (wide figure ↓ spans article + margin)                                   │
│                     ┌──────────────────────────────────────────────────────────────────────┐ │
│                     │ Fig. 2 · Awareness doubled after the price reveal                    │ │
│                     │ [ line chart: Day 1–12, ink event flags D1 · D3 · D5 ]               │ │
│                     │ Run 2 · Days 1–12 · n = 60                          Table view · CSV │ │
│                     └──────────────────────────────────────────────────────────────────────┘ │
│                     “At $219 I'd wait for a demo day.” — @dinkdana · ■ Club · Day 5 →        │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```
Comparison mode (2–4 variant runs), shown as §2:
```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ COMPARING  [A · $199]  [B · $219 ● focus]  [C · $239]     3 runs · 60 agents · 12 days       │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Metric                   A · $199          B · $219 (baseline)    C · $239                   │
│ Purchase intent          31% 26–36 ▔▔▔     27% 23–31              19% 15–24  ▼8pts           │
│ Mean sentiment           +0.21 ▔▔▔▔        +0.12                  −0.04  ▼0.16               │
│ Awareness, Day 12        44%               41%                    46% ▔▔▔                    │
│ Top narrative            “worth the spin”  “wait for demo day”    “priced out”               │
│ ▔▔▔ best in row (2 px signal underline + hidden “best”) · ▲▼ vs baseline, readout type       │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```
Mobile:
```text
┌────────────────────────────┐  ┌────────────────────────────┐
│ ‹ Paddle at $219 $2.14   ≡ │  │ ‹ Report         $2.14   ≡ │
╞════════════════════════════╡  ╞════════════════════════════╡
│ REPORT · SIMULATED         │  │ §2 Headline predictions    │
│ How will the pickle-       │  │ ┌────────────────────────┐ │
│ ball community react       │  │ │ Intent, club players   │ │
│ to our new paddle          │  │ │ 27%  23–31%            │ │
│ at $219?                   │  │ │ ●●●○ Likely            │ │
│ Curious but price-wary…    │  │ └────────────────────────┘ │
│ [ Contents ▾ ] [Export]    │  │ ┌────────────────────────┐ │
│ §1 Executive summary       │  │ │ Sentiment, all         │ │
│ Serif prose, 17 px…¹       │  │ │ +0.12 ±0.08            │ │
└────────────────────────────┘  │ │ ●●○○ Uncertain         │ │
                                │ └────────────────────────┘ │
                                │ “At $219 I'd wait…”        │
                                │ @dinkdana · Club · D5 →    │
                                └────────────────────────────┘
```
- Sections (Launch & pricing): §1 Executive summary · §2 Headline predictions · §3 How the conversation evolved · §4 Segment deep-dives · §5 Price and value · §6 Narratives and quotes · §7 Competitive context · §8 Risks · §9 Recommendations · §10 Methodology, assumptions and cost. Other templates keep the frame and swap sections. Per section: ≤ 4 paragraphs, ≤ 2 figures, ≤ 3 quotes, ≤ 1 Callout. Recommendations are numbered, each with expected effect, likelihood and "based on §x".
- Comparison mode: variants as letter chips in the header; ComparisonTable becomes §2; every chart uses emphasis with the Focus variant in signal; segment deep-dives become small multiples, one column per variant.
- Export: Markdown (same structure, figures as tables, quotes with post IDs); Print/PDF via the print stylesheet (A4, TOC and actions hidden, figures never split, citations printed as `[post 3f2a]`).
- Loading: header renders from run data at once; sections stream in as written (h2 bar + 4 prose lines each) with "Writing §6 Narratives…" under the TOC. Failure: ErrorState "Retry writing", finished sections kept.

### 6.6 `/runs/[groupId]/interview` chat and panel survey
```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ◎ Parallel World Simulator   … › Run 3 › Interviews               Today $2.14   ◐   Settings │
╞══════════════════════════════════════════════════════════════════════════════════════════════╡
│ ┌─ AGENTS (60) ────────────┐ Chat with one agent   Panel survey                              │
│ │ [⌕ Search agents ]       │ ━━━━━━━━━━━━━━━━━━━                                             │
│ │ [All][Club][Rec][Coach]  │ ┌─────────────────────────────────────────────────────────────┐ │
│ │ ◍ Dana Ruiz  ■ Club   ▌  │ │ ◍ Dana Ruiz  @dinkdana  ■ Club players · ·· micro           │ │
│ │ ◍ Lee Park   ■ Rec       │ │ State after Run 3 · Day 12 · sentiment +0.30 · intent 41%   │ │
│ │ ◍ Sam Okafor ■ Coach     │ ├─────────────────────────────────────────────────────────────┤ │
│ │ ◍ Ana Silva  ■ Club      │ │ YOU                                                         │ │
│ │ ◍ Raj Mehta  ■ Rec       │ │ What would make you buy at $219?                            │ │
│ │ …                        │ │ @DINKDANA · SIMULATED                                       │ │
│ └──────────────────────────┘ │ ┃ Honestly? A demo day. I've been burned by paddles         │ │
│                              │ ┃ that felt dead after a month. I'd want to hit it first.   │ │
│                              │                                                             │ │
│                              │ [What would make you switch?]  [Is $219 fair for you?]      │ │
│                              │ ┌ Ask Dana… ─────────────────────────────┐  [ Send ↵ ]      │ │
│                              └─────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```
Panel survey (builder → results):
```text
┌─ PANEL BUILDER ─────────────────────────────┐ ┌─ PRICE SENSITIVITY ──────────────────────────┐
│ PANEL · 60 agents · ≈ $0.31 · ~1 min        │ │ n = 60 · All agents | By segment             │
├─────────────────────────────────────────────┤ │ 100%┤╲ too cheap            too expensive ╱  │
│ 1  Price sensitivity (4 questions)        ⋮ │ │     │  ╲ bargain    OPP $189       ╱         │
│    floor $149 · ceiling $299 · step $10     │ │     │   ╲_______ ● ______  ● PME $239        │
│ 2  Scale 1–5: “How excited are you?”      ⋮ │ │   0%┼──────────┬────────────┬───────────     │
│ 3  Open: “What would stop you?”           ⋮ │ │     $149      $199         $249              │
│                                             │ │ Acceptable range $179–$239 (world wash)      │
│ [ + Add question ]            [ Run panel ] │ └──────────────────────────────────────────────┘
└─────────────────────────────────────────────┘                                                 
```
Mobile: picker → chat:
```text
┌────────────────────────────┐  ┌────────────────────────────┐
│ ‹ Run 3          $2.14   ≡ │  │ ‹ Agents         $2.14   ≡ │
╞════════════════════════════╡  ╞════════════════════════════╡
│ Chat   Panel survey        │  │ ◍ Dana Ruiz ■ Club         │
│ ━━━━                       │  │ after Run 3 · +0.30        │
│ [⌕ Search agents     ]     │  │ YOU                        │
│ [All][Club][Rec][…]        │  │ What would make you buy?   │
│ ◍ Dana Ruiz   ■ Club       │  │ @DINKDANA · SIMULATED      │
│ ◍ Lee Park    ■ Rec        │  │ ┃ Honestly? A demo day…    │
│ ◍ Sam Okafor  ■ Coach      │  │ [Ask Dana…      ] [↵]      │
│ Tap → chat                 │  └────────────────────────────┘
└────────────────────────────┘                                
```
- Picker (AgentCards: search, segment chips, sort by stance) + tabs Chat · Panel survey; `?agent=<id>` preselects (from PersonaDrawer). Panel results replace the builder; "Edit and rerun" keeps the question set. Progress while answering: "41 of 60 answered" (world meter).
- Empty: no agent selected → "Pick an agent to interview. Their answers draw on everything they saw and said in this run."; no panel yet → builder with starter sets.

### 6.7 `/settings` (read-only)
```text
┌────────────────────────────────────────────────────────────┐  ┌────────────────────────────┐
│ ◎ Parallel World Simulator   Settings                    ◐ │  │ ‹ Scenarios      $2.14   ≡ │
╞════════════════════════════════════════════════════════════╡  ╞════════════════════════════╡
│ Settings                                                   │  │ Settings · read-only       │
│ Read-only. Change these in the deployment environment.     │  │ ┌────────────────────────┐ │
│ ┌───────────────────────────┐ ┌──────────────────────────┐ │  │ │ PROVIDER  ✓ Connected  │ │
│ │ PROVIDER  ✓ Connected     │ │ COST CAPS                │ │  │ │ Agents   haiku…        │ │
│ │ Agents   claude-haiku…    │ │ Replica $2 · Group $10   │ │  │ └────────────────────────┘ │
│ │ Analysis claude-sonnet…   │ │ Concurrent   3 replicas  │ │  │ ┌────────────────────────┐ │
│ │ env AI_PROVIDER           │ │ env MAX_*_COST_USD       │ │  │ │ COST CAPS              │ │
│ └───────────────────────────┘ └──────────────────────────┘ │  │ │ Replica $2 · Group $10 │ │
│ ┌───────────────────────────┐ ┌──────────────────────────┐ │  │ └────────────────────────┘ │
│ │ DEFAULTS 80 · 3× · 16 rd  │ │ HEALTH ✓ DB ✓ Jobs ✓ AI  │ │  │ ┌────────────────────────┐ │
│ └───────────────────────────┘ └──────────────────────────┘ │  │ │ HEALTH  ✓ ✓ ✓          │ │
└────────────────────────────────────────────────────────────┘  │ └────────────────────────┘ │
                                                                └────────────────────────────┘
```
- Cards: Provider and models, Defaults, Cost caps, Access (code gate on/off), Health (database, jobs, provider, checked time). Every value shows its environment variable in readout type; no inputs. Health errors name the fix ("Provider key missing: set ANTHROPIC_API_KEY"). Loading: card skeletons, "Checking…" per health row.

---
## 7. Data visualization rules
### 7.1 Form per metric (decide the form before color)
| Metric / question | Form | Color job |
|---|---|---|
| Awareness, intent over days | line; by segment ≤ 4 lines with end labels, more → small multiples | single (`foreground` / `world-glow`) or categorical |
| Mean sentiment over days | line against a labelled zero baseline ("Neutral"), optional 10% uncertainty band | single ink line; no polarity washes |
| Sentiment distribution over days, or by segment | diverging stacked bars centered on zero, neutral bin straddling it | diverging (5 stops) |
| Sentiment segment × day | heatmap, values on hover and in table view | diverging, interpolated `in oklab` |
| Final intent distribution | 5-bin column histogram | sequential steps 3–7 (ordinal) |
| Share of voice | horizontal bars for the selected day; trend = emphasis lines | emphasis: subject signal, others `viz-other` |
| Segment shares | SegmentBar (100% stacked) | categorical |
| Price sensitivity (four Van Westendorp curves) | 4 cumulative lines + intersection markers (OPP, IPP, PMC, PME) + acceptable-range band | lines ink / ink-2 with end labels, markers signal, band `world-wash` |
| Panel choice / yes-no / open themes | sorted horizontal bars / two-part bar / theme bars + quotes | single `world`; yes `world`, no `viz-other` |
| Variants (2–4) | ComparisonTable + VariantDotPlot (rows = metrics, letter-labelled dots) + emphasis lines | emphasis |
| One headline number, cost, activity | MetricTile, CostBadge meter, sparkline (not charts) | delta tokens; status thresholds; `viz-seq-5` |

Never: dual y-axes (two measures → two charts, or index both to 100 at Day 1), pie or donut (use bars or SegmentBar), word clouds (use theme bars), rainbow ramps, 3D, a number on every point.

### 7.2 Color assignment
- **Segments** get `colorSlot` 1–8 once, at world build, in descending share; the slot is stored on the segment and never re-derived from rank, filter or sort, so filtering never repaints survivors. A rebuilt world assigns fresh slots.
- **Series ladder**: 1–3 color + direct labels; 4 direct labels mandatory; 5–6 legend, prefer small multiples; 7–8 ceiling. All-pairs forms (scatter, shared-legend small multiples) cap at 3: fold the rest into "Other" (`viz-other`) or facet. The graph's Type mode may use 6 hues only because every hue is paired with a shape (composite encoding).
- **Single series** uses `foreground` on paper and `world-glow` in the observatory (this system's single-series choice). **Emphasis** = signal for the focus, `viz-other` for context. **Polarity** = diverging only. Status colors appear in charts only via CostBadge.

### 7.3 Marks, axes, legends, tooltips
- Marks: bars ≤ 24 px thick with a 4 px rounded data end, square at the baseline; lines 2 px, round joins; markers ≥ 8 px with a 2 px surface ring; area fills 10% of the series color; 2 px surface gap between touching bars and stacked segments; never a stroke around a mark.
- Chrome: baseline `viz-axis` 1 px; gridlines `viz-grid` 1 px solid, horizontal only, never dashed; ticks `text-xs` muted, tabular; clean y ticks (0/25/50/75/100%, −1/0/+1); compact from 1,000 ("1K"); x = "Day 1…Day 12" (sim time, never dates), ≤ 6 ticks on mobile. Fixed x domain during live runs.
- Text: titles state the finding, subtitles state what and units, the source line states run, days and n. Text never wears series colors.
- Legend for ≥ 2 series: above the plot, left-aligned, swatch mirrors the mark (rect for bars, short line for lines), click or Enter isolates a series. Direct labels at line ends and bar tips for the series the story is about; collisions → leader lines or small multiples.
- Tooltip: crosshair snapping to the day on line/area; per-mark on bars and cells; value first (sans 600) then series name (muted) keyed by a short line stroke; identical on keyboard focus; labels inserted with `textContent`; hit targets ≥ 24 px (nearest-point for dots). Tooltips enhance, never gate: every value is also in the table view.
- States: first load = chart-sized skeleton including the axis band; refetch = previous render at 60% opacity; empty = real axes + caption "No data yet: starts after Day 1"; error = ErrorState inside the figure.

### 7.4 Dark mode, observatory, accessibility
- Charts read colors from scope variables, so one component renders correctly on paper, night paper and both observatories with no re-render on theme change. Recharts props use `var(--viz-cat-1)` etc.; canvas surfaces resolve tokens with `useChartColors(ref)` (computed style of the canvas element) and refresh on `resolvedTheme` change. Dark steps are validated on all dark surfaces (§3.4); never reuse light steps on dark.
- Every ChartFigure has a figcaption, an `aria-describedby` one-sentence summary generated from the data ("Awareness rose from 8% on Day 1 to 41% on Day 7; club players led at 58%."), and a Table view (`<table>` with caption and sortable headers) with the same numbers.
- Texture fallback (opt-in "Patterns in charts", `forced-colors`, print): one line texture at 45° for negative bins and 135° for positive (the angle carries the sign), rotation steps for categorical stacks, strokes in `CanvasText` under forced colors. Reduced motion: no draw-in; data is visible immediately.

### 7.5 `ChartSpec` → component mapping
```ts
// lib/report/chart-spec.ts: declared by the report writer, validated with Zod, rendered client-side
type ChartSpec = {
  id: string;                    // anchor: #fig-<id>
  kind: "trajectory" | "distribution" | "shareOfVoice" | "segmentShares"
      | "priceSensitivity" | "heatmap" | "variantDots" | "statRow";
  title: string;                 // the finding, sentence case
  subtitle?: string;             // what is plotted + units
  source: { runIds: string[]; metric: MetricKey; by?: "segment" | "variant" | "platform"; days?: [number, number] };
  emphasis?: string[];           // series drawn in signal; all others viz-other
  annotations?: { day: number; label: string; kind: "event" | "note" }[];
  size?: "inline" | "wide" | "full";
  caption?: string;              // takeaway or limitation
};
```

| `kind` | Component (`components/charts/`) | Form | Color job |
|---|---|---|---|
| `trajectory` | `TrajectoryChart` | line(s) over days | single · categorical (`by: segment`) · emphasis (`by: variant`) |
| `distribution` | `DistributionChart` | diverging stacked bars | diverging |
| `shareOfVoice` | `ShareOfVoiceChart` | horizontal bars | emphasis (subject) |
| `segmentShares` | `SegmentBar` | 100% stacked bar | categorical |
| `priceSensitivity` | `PriceSensitivityChart` | 4 cumulative lines + markers + band | ink, signal markers, world band |
| `heatmap` | `SentimentHeatmap` | segment × day cells | diverging (`oklab`) |
| `variantDots` | `VariantDotPlot` | dot plot per metric | emphasis |
| `statRow` | `MetricTile` × n | stat tiles | delta tokens |

`ChartSpecRenderer` rejects unknown kinds or metrics not present in the evidence pack: the figure then shows "Chart unavailable" plus a table of whatever data exists. It never guesses a chart.

---
## 8. Content and microcopy
### 8.1 Voice
Confident, warm, precise. Short sentences, numbers before adjectives, second person for instructions. The product never claims to know the future: findings are "in this simulated world" and "suggest". No hype ("revolutionary", "magic"), no exclamation marks, no emoji, no "LLM" or "tokens" outside Settings and cost detail. Buttons are verb + object in sentence case: "Build world", "Start run", "Write report", "Interview agent", "Run panel", "Compare runs"; destructive buttons name the outcome ("Delete scenario"). Disclosure is built in: report kicker "SIMULATED", quote kicker "SIMULATED AGENT", a methodology section in every report, and the first-run note "Results describe a simulated population built from your seeds. Use them to decide what to test, not as a sales forecast."

### 8.2 Naming
| Term | Meaning | Avoid |
|---|---|---|
| Scenario | a question + seeds + template | project, study |
| Seed | a document, link or note the world starts from | source file |
| World | knowledge + agents + social graph built from seeds | universe, sandbox |
| Agent | one simulated person (engineering may say persona; UI says "Agent profile") | bot, AI user |
| Segment | a group of agents with shared traits and a population share | cohort, cluster |
| Run | one simulation over N days, optionally a variant | job, execution |
| Day | one simulation round (all templates use one round = one day; "round" appears only in logs) | tick, step |
| Event | a scheduled intervention: launch post, price reveal, competitor reaction | trigger |
| Variant | a run that changes one thing for comparison, lettered A–D | arm, branch |
| Report · Interview · Panel | written analysis · chat with one agent · survey of many | output · prompt · query |
| Feed · Forum | the simulated short-post and threaded platforms | names of real networks |

### 8.3 Numbers and time
| Kind | Rule | Example |
|---|---|---|
| Percent | no space; 0 decimals ≥ 10, 1 decimal < 10; ranges with an en dash | 34%, 4.5%, 23–31% |
| Change of a percentage | "pts", signed, with ▲/▼ | ▲ 6 pts |
| Sentiment | signed, 2 decimals, true minus (U+2212) | +0.32, −0.18, 0.00 |
| Counts | thousands separators; compact from 10,000 in tiles only | 1,284 · 12.9K |
| Cost | `$` + 2 decimals; tiny amounts "< $0.01"; per-call cost in logs 4 decimals | $1.84, $0.0042 |
| Product price | no decimals when whole | $219 |
| Duration, ETA | "4 min 12 s"; "~3 min left"; "< 1 min left" | |
| Simulated time | Day N of M; post time on the sim clock; never real dates | Day 7 · 09:40 |
| Real time | relative under 24 h, then date + time; full timestamp in tooltip; logs 24 h mono; locale via `Intl` | 12 min ago · Oct 18, 14:32 |
| IDs | 4-character short form in UI, full on copy | post 3f2a |

### 8.4 Likelihood and confidence
Two scales, never mixed. **Likelihood** (probability that an outcome happens in the simulated world):

| Word | Range | Meter |
|---|---|---|
| Almost certain | ≥ 0.90 | ●●●● |
| Likely | 0.66–0.89 | ●●●○ |
| Uncertain (as likely as not) | 0.34–0.65 | ●●○○ |
| Unlikely | 0.11–0.33 | ●○○○ |
| Very unlikely | ≤ 0.10 | ○○○○ |

**Confidence** (how much to trust an estimate; value 0–1 supplied by the report engine with its basis): High ≥ 0.75 · Moderate 0.50–0.74 · Low < 0.50, the last with a warning icon and "Treat as directional". Writing rules: the word always travels with the number ("likely, 72%"), estimates always carry a range ("27%, 23–31%"), and "will" is replaced by "is likely to" with the scope stated ("In this world, intent is likely to land at 23–31%").

### 8.5 Copy formulas
Empty: what this area will show + what makes it fill + one action ("No runs yet. A run lets the world talk for 8 days and measures what changes. [Start run]"). Error: what happened + why, if known + what to do ("Couldn't fetch example.com/launch. The site didn't answer within 10 seconds. Try again, or paste the text instead."). Confirm: verb + object question, a consequence sentence with numbers, buttons named by outcome. Toast: past tense, ≤ 8 words ("World built: 60 agents in 6 segments.").

---
## 9. Accessibility and motion policy
### 9.1 Baseline
**Target: WCAG 2.2 AA.** Contrast is validated (§3.4). Focus is always visible and never obscured (`scroll-margin-top: 5rem` under the sticky masthead). Targets ≥ 24 × 24 px everywhere, ≥ 44 × 44 px on coarse pointers. Content reflows at 320 px and survives 200% text zoom. One `h1` per page, no skipped heading levels, `lang="en"`, skip link first. Route changes move focus to `main` and announce the page title.

### 9.2 Live content
Run progress announces politely at most once per day completed ("Day 7 of 12 complete. Awareness 41%."), never per post. Feed uses `role="feed"` with `aria-busy` during batch inserts; the new-posts pill is a button. Chat streams announce once on completion. Toasts polite, errors assertive. Nothing auto-advances except live data and running indicators, and every live region can be paused (Follow live, Pause run).

### 9.3 Keyboard patterns
| Surface | Keys |
|---|---|
| Global | Tab order = visual order; `/` focuses the page's search field; `?` opens the shortcut sheet; Esc closes the top overlay. No single-key shortcuts while typing; none for Pause, Cancel or Delete. |
| Tabs, segmented controls, radio cards | ←/→ (↑/↓ for vertical), Home/End |
| EntityGraph | Tab focuses the canvas; ←↑→↓ select the nearest node in that direction; N / Shift+N next/previous neighbor; Enter opens EntityDetail; + / − zoom; 0 fits; L toggles list view; Esc clears selection, a second Esc leaves the canvas. Selection is announced ("Paddle X, product, 14 relations, 3 of 214"). |
| LiveFeed and Forum (APG feed pattern) | Page Down / Page Up next/previous post (J / K aliases); Enter opens the thread; R jumps to the focused post's replies; Ctrl+End / Ctrl+Home leave the feed |
| Charts | ←/→ days, ↑/↓ series, Home/End, Esc leaves; tooltip follows focus |
| AgentTable | grid pattern: arrows move cells, Enter opens the row |
| SegmentBar handles, EventTimeline markers | ←/→ adjust, Shift = 5 × step |

### 9.4 Motion and verification
Durations come only from the tokens in §3.8; reduced motion collapses them to opacity-only. One animated group per update; animations are interruptible and never block input; no parallax, no looping decoration. Verification: Playwright + axe-core on every route in both themes; screenshots at 390, 768, 1024, 1280, 1536; scripted keyboard walkthroughs of the graph and feed; reduced-motion and forced-colors emulation; `pnpm check:tokens` in CI.

---
## 10. Implementation notes
### 10.1 Placement
Placement rules are defined by `docs/FOLDER_STRUCTURE.md`; where this section differs, FOLDER_STRUCTURE.md wins.
```text
app/globals.css · app/fonts.ts  tokens (§3.10) · next/font config (§3.7); app/layout.tsx = ThemeProvider + AppShell
components/ui/                  shadcn primitives, re-themed per §5.0; no product knowledge
components/                     app-shell/ page-header/ status-pill/ cost-badge/ empty-state/ error-state/ confirm/
                                theme-toggle/ observatory/ segment/ (SegmentChip, AgentAvatar) stepper/
components/charts/              ChartFigure, ChartSpecRenderer, TrajectoryChart, DistributionChart, ShareOfVoiceChart, SegmentBar,
                                PriceSensitivityChart, SentimentHeatmap, VariantDotPlot, MetricTile, Sparkline, use-chart-colors.ts
features/scenarios/components   ScenarioCard, TemplateCard, ScenarioWizard, SeedDropzone, SeedList
features/knowledge/components   EntityGraph, EntityDetail, EntityList
features/world/components       SegmentCards, DiversityStats, AgentTable, AgentCard, PersonaDrawer
features/runs/components        RunProgressHeader, LiveFeed, PostCard, ThreadSheet, EventTimeline, RunSetupSheet, LogDrawer
features/reports/components     ReportLayout, ReportToc, ReportSection, PredictionTable, QuoteCard, Callout, ComparisonTable
features/interviews/components  AgentPicker, InterviewChat, PanelBuilder, PanelResults
features/settings/components    SettingsCards
```

Dependency rule: `features/*` may import `components/*` and `components/ui/*`; `components/*` never imports `features/*`; features never import each other (shared pieces move up to `components/`).

### 10.2 Theming rules
- Tokens only: no hex or `oklch()` in TSX, no `dark:` color variants, no inline colors except `var(--…)`.
- Simulated-world views render inside `<ObservatoryWindow>`. Portaled overlays (popover, menu, dialog, toast) render in the page scope (paper); a portaled panel that must be glass sets `data-surface="observatory"` on its content element.
- SVG and Recharts use raw scope variables (`stroke="var(--viz-cat-3)"`), never the `--color-*` theme aliases (with `@theme inline` they are not guaranteed to exist at runtime).
- `segmentColor(slot)` returns `var(--viz-cat-N)` for the stored `colorSlot` N. Canvas surfaces use `useChartColors(ref)` and re-resolve on theme change.

### 10.3 Adding a chart
1. Pick the form from §7.1 (check first whether it is a stat tile). 2. Add a `kind` to `ChartSpec` and its Zod schema. 3. Build it in `components/charts/` inside `ChartFigure` (title, subtitle, legend, source, table view, summary). 4. Colors only from §3.3 by job; a new categorical palette must pass the validator in both modes and be added to §3.4. 5. Tooltip and keyboard per §7.3 and §9.3. 6. Tests: visual snapshots in all four scopes, table view equals the data, keyboard path, reduced motion, empty and error states. 7. Add the row to the §7.5 mapping.

### 10.4 Token check (`pnpm check:tokens`)
`scripts/check-tokens.mjs` parses the four scopes of `app/globals.css`, converts every `oklch()` to sRGB (fails if out of gamut), asserts every §3.4 pair against its threshold, and runs the dataviz validator on `--viz-cat-*` (light and dark, all four chart surfaces, adjacent plus first-three all-pairs). Runs in CI; any token edit must pass it.

### 10.5 Do and don't
| Do | Don't |
|---|---|
| One signal (primary) action per view | Two vermilion buttons side by side |
| Title charts with the finding | "Chart 1: Sentiment" |
| Keep the previous render while refetching | Flash skeletons on every poll |
| Use sim time ("Day 7") on simulated content | Real clock times on posts |
| Name segments next to their swatch | Color text in segment colors |
| Inline confirm for in-context destructive actions | `window.confirm`, `alert`, `prompt` |
| Put the simulated world inside ObservatoryWindow | Dark panels elsewhere "for drama" |
| `readout` for IDs, costs, counters, logs | Mono for prose or headings |
| Newsreader for questions, headings, report prose | Serif for tile values, buttons or table numbers |
| Fixed x domains during live runs | Rescaling axes every round |

---
## 11. Alignment addendum (v0.2)
Brings this spec in line with `docs/design/DESIGN.md` v0.4 (§1.3, §3, §4.5, §4.5b, §5.1, §5.2, §8) and the matching requirements (FR-RUN, FR-REP, FR-RPT, FR-INT, FR-CMP, FR-EXP). Tokens and components in §1–§10 stand; **where a line above conflicts with this section, this section wins.**

### 11.0 Superseded statements
| Where above | Was | Now |
|---|---|---|
| §6.2, §6.3 (run setup) | an older default population size and a "Days 4–30" field | 80 agents (20–300); run preset + round schedule + replicas (§11.1) |
| §3.8, §5.4, §6.4, §7.3, §8.2–8.3 | one round = one day; "Day 7 of 12"; x axis "Day 1…Day 12" | rounds of 1–48 simulated hours; `R07/16` + "Day 3 · afternoon"; line charts on simulated time (§11.2) |
| §4–§6 routes | run routes keyed by the single-run id | `/runs/[groupId]`, `/runs/[groupId]/interview` (headings in §6.4 and §6.6 now use these) |
| §5.4 RunProgressHeader | Pause control | No pause in the API: **Cancel** (the group, inline confirm) and **Resume** (failed or cancelled replicas) |
| §5.4 MetricTile, §5.5 charts | single-run values | median + 10–90% band across replicas, n stated; no band when n < 2 |
| §5.6 PredictionTable, ComparisonTable | estimate + likelihood; absolute values per variant | §11.4 columns; relative lift vs baseline with bands |
| §6.5 section list | Executive summary first | decision-memo order, Verdict first (§11.4) |
| CostBadge examples | "$0.84 / $5.00" per run | per-replica cap $2.00, per-group cap $10.00 |
| §7.5 ChartSpec kinds | `variantDots` | `lift` replaces it; new `gaborGranger`, `baselineCompare`; `trajectory` gains `band` and `x: "simHours" \| "round"` |
| §8.2 naming | Run = one simulation; Day = round | **Run** = run group (UI term) made of **Replicas** ("Replica 2 of 3"); **Round** = schedule step; **Day** = calendar day |

### 11.1 Population and run configuration
| Field | Where | Spec |
|---|---|---|
| World size | Wizard step 3; World "Rebuild" | slider 20–300, step 10, **default 80**; changing it after runs creates a new world version (§11.5) |
| Segments | Wizard step 3 | Propose (default) · Library (e.g. "Pickleball buyers · 8 segments") · Define my own |
| Run preset | Wizard step 3 ("First run") and New run sheet | three radio cards, `standard` preselected; editing any field marks the choice "Custom". In New run the agent count is the world's; a preset that expects another size says "Thorough expects 150 agents; this world has 80. The run uses 80." |
| Schedule | New run sheet | select `launch-week` (default, 16 rounds, 192 h, Day 1 09:00 → Day 9 09:00) · `uniform-12h` (14 rounds, 7 days) · `launch-week-extended` (20 rounds) · Custom → schedule editor; a timeline strip shows round starts and day ticks |
| Custom schedule | Schedule editor | table of rounds: hours 1–48 each, 1–30 rounds, computed start and label per row; Add round, Repeat last × n; events outside the schedule are flagged inline ("Day 12 is outside Day 1–8") |
| Replicas | New run sheet | slider 1–7, default 3, **live estimate beside it** ("≈ $0.62 · ~8 min", recomputed from N, schedule, replicas, max active); at 1–2 a warning note: "Bands need at least 3 replicas." |
| Advanced (collapsed) | New run sheet | max active per round (default 40), per-replica cost cap (≤ $2.00; the group cap $10.00 is read-only), base seed (editable; replica seeds listed "1000 · 1001 · 1002"), auto-report (on) |

| Preset | Agents | Replicas | Schedule | Typical cost |
|---|---|---|---|---|
| `quick` | 40 | 1 (no band) | `uniform-12h`, 8 rounds | ≈ $0.05 |
| `standard` (default) | 80 | 3 | `launch-week`, 16 rounds | ≈ $0.5–0.9 incl. analysis |
| `thorough` | 150 | 5 | `launch-week-extended`, 20 rounds | ≈ $2.5–4 |

Cap env names come from `lib/config/env` (Settings shows them): `MAX_REPLICA_COST_USD` (per replica, default $2.00), `MAX_RUN_GROUP_COST_USD` (per run group, default $10.00) and `MAX_CONCURRENT_RUNS` (default 3, counts replicas); the UI reads the registry.
```text
┌─ NEW RUN ───────────────────────────────────────────────────┐ ┌─ CUSTOM · 18 rd · 240 h ─────┐
│ Variant label  [ B · $219                         ]         │ │ #  Hours Start    Label      │
│ PRESET  ( ) Quick       (●) Standard      ( ) Thorough      │ │ 1  [ 6]  D1 09:00 morning    │
│         40 · 1× · 8 rd  80 · 3× · 16 rd   150 · 5× · 20 rd  │ │ 2  [ 6]  D1 15:00 afternoon  │
│         ≈ $0.05         ≈ $0.5–0.9        ≈ $2.5–4          │ │ 3  [ 6]  D1 21:00 evening    │
│ Schedule [ launch-week · 16 rounds · 192 h ▾ ]        Edit… │ │ 4  [ 6]  D2 03:00 night      │
│ ││││ │ │ │ │ │ │  │    │      │      │      │               │ │ …                            │
│ D1   D2      D3      D4      D5     D6     D7     D8        │ │ 18 [48]  D9 09:00 Days 9–10  │
│ Replicas 1 ──●──────────── 7   3           ≈ $0.62 · ~8 min │ │ [+ Round] [Repeat ×n]        │
│ Events  D1 09:00 Launch post · D3 09:00 Price reveal        │ │ 1–30 rounds · 1–48 h         │
│ Advanced ▸  max active 40 · cap $2.00/replica · seed 1000   │ │ outside events flagged       │
│                                   [ Cancel ]  [ Start run ] │ └──────────────────────────────┘
└─────────────────────────────────────────────────────────────┘                                 
```

### 11.2 Simulated time labels
| Context | Format | Example |
|---|---|---|
| Round readout | `R` + 2-digit round / total (unchanged) | `R07/16` |
| Round label | calendar day of the round's start + day-part of its start: morning 06:00–11:59 · afternoon 12:00–17:59 · evening 18:00–21:59 · night 22:00–05:59 | Day 3 · afternoon |
| Rounds ≥ 24 h | the day, or the span | Day 6 · Days 9–10 |
| Round tooltip | label + exact span | R09 · Day 3 · afternoon (17:00–01:00) |
| Posts, events | sim clock, unchanged | Day 3 · 14:20 |
| Line charts | x = simulated hours over the whole schedule, ticks at day starts, an 8 px dot at every round end (dense early rounds stay visible), tooltip snaps to the nearest round | — |
| Per-round bars | x = round index; day label under the first round of each day | — |
| Prose | "by the afternoon of Day 3", "in round 7 of 16" | — |

### 11.3 Live run group `/runs/[groupId]`
```text
╭─ OBSERVATORY ────────────────────────────────────────────────────────────────────────────────╮
│ RUN B · “$219” · LAUNCH & PRICING                      ● Running · 1 of 3 replicas completed │
│ R08/16 · Day 3 · morning · ~4 min left   $0.84 / $10.00 ▮▯▯▯▯         [ Cancel ]  [ Resume ] │
│ Replica 1  ■■■■■■■■■■■■■■■■  ✓ completed                                                     │
│ Replica 2  ■■■■■■■■■▣······  R10 · Day 4 · night                                             │
│ Replica 3  ■■■■■■■■▣·······  R09 · Day 3 · afternoon                                         │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Awareness 41% (36–47%)  Sentiment +0.18 (+0.09–0.24)  Intent 23% (19–28%)  n = 3 · 80 agents │
│ ┌ Fig · Awareness, median and 10–90% band across replicas ────────┐  LIVE  Feed │ Forum      │
│ │ 60%┤                ░░░░░░░▓▓▓▓▓▓ Club 58%                      │  Replica [1] [2] [3]     │
│ │    │      ░░░▓▓▓▓▓▓▓▓▓░░░                                       │  Replica 2 of 3 · R10    │
│ │  0%┼──────┬──────┬──────┬──────┬───── simulated time            │  ┌─────────────────┐     │
│ │    Day 1  Day 2  Day 3  Day 4   ● round ends   ┆ playhead       │  │ ◍ @rallyqueen … │     │
│ └─────────────────────────────────────────────────────────────────┘  └─────────────────┘     │
│ ▤ Log · Replica 2 ▾ · 1 warning · 14:32:05 R10 B2/3 complete                               ▴ │
╰──────────────────────────────────────────────────────────────────────────────────────────────╯
```
- **Replica lanes** replace the single progress bar: one lane per replica (≤ 7), cells per round, lane end shows status (queued "waits for a free slot" · R09 running · ✓ completed · ◐ partial "cost cap" · ✕ failed + Resume · ⊘ cancelled). The header states "1 of 3 replicas completed" (or "2 of 3 completed, 1 failed"). The ticker `R08/16` is the **aggregate frontier**: the last round every non-failed replica has finished, i.e. how far the bands reach.
- **Metrics**: tiles show median + band in readout type ("41% (36–47%)") and "n = 3 · 80 agents"; with n < 2: value only + "1 replica: no band". Charts draw the median as the 2 px line and the band as a 10% wash of the same color; a "Show replicas" toggle adds each replica as a 1 px `viz-other` line. Up to 2 series show bands; 3–4 series show bands only on the focused or isolated series. A "More metrics" drawer adds E-I (polarisation), Gini (attention concentration), stance diversity, virality, cascade depth, each with bands.
- **Replica switcher** (`ReplicaSwitcher`, segmented control `Replica 1 · 2 · 3`, labels 1-based for API index 0…n−1, default index 0, URL `?replica=0`, a status dot per segment) scopes Feed, Forum and the log; the stream header repeats "Replica 2 of 3". Below 768 px it is a select in the stream header. After completion the header shows **Write report** and **Create variant**.

### 11.4 Report `/reports/[id]`
Memo order (FR-RPT-04): Verdict & evidence table · Executive summary · Headline predictions · How the conversation evolved · Segment deep-dive · Price & value perception · Narratives, objections and misinformation risks · Competitive context · Risk register · Compliance & certification gate · Recommendations · Confidence: what would change our mind · Scenario comparison · Methodology, assumptions, limitations and cost. Non-memo templates open with a one-sentence bottom line + confidence instead of the verdict.
```text
┌────────────────────────────────────────────────────────────┐  ┌─ HOW THIS WAS BUILT ─────────┐
│ REPORT · LAUNCH & PRICING · SIMULATED   [ E4 · synthetic ] │  │ Evidence pack              × │
│ How will the pickleball community react to our             │  │ 2,814 posts · 16 rounds      │
│ new paddle at $219?                                        │  │ 3 replicas · 9 narratives    │
│ synthetic evidence: directional, best for comparing        │  │ Models haiku / sonnet 5.5    │
│ options, not for absolute market sizing                    │  │ Seeds 1000 · 1001 · 1002     │
└────────────────────────────────────────────────────────────┘  │ Sections 14 ok · 0 failed    │
┌─ VERDICT ──────────────────────────────────────────────────┐  │ Citations 31 kept, 3 dropped │
│ ●●●○  Conditional go                                       │  │ Charts 9 shown · 1 dropped   │
│ Intent likely 23–31% among club players; $219 trails       │  │ Verdict Go → Conditional go  │
│ $199 on intent but holds sentiment.                        │  │ Numeric-only baseline        │
│ Ceiling: synthetic evidence only (E4). Go needs human      │  │ Awareness +6 pts ✓ signal    │
│ evidence graded E1–E3 and no open compliance condition.    │  │ Intent +1 pt                 │
│ CONDITIONS                                                 │  │   ≈ No added signal          │
│ 1 Calibration panel n ≥ 150 · Insights · due Nov 15        │  │ 7m40s · $0.71 (est $0.62)    │
│ 2 Approved-list status confirmed · Legal · Nov 1 GATING    │  └──────────────────────────────┘
│ What would change our mind ↓              Evidence table ↓ │                                  
└────────────────────────────────────────────────────────────┘                                  
```

| Element | Spec |
|---|---|
| `VerdictBanner` | paper card, 4 px left rule; verdict word in serif `display-md` with a 4-dot ordinal meter: Go ●●●● (rule `foreground`, check) · Conditional go ●●●○ (`warning`, circle-alert) · Limited release ●●○○ (`warning`) · No-go ●○○○ (`destructive`, circle-x). Then the rationale (serif `lead`), the **ceiling line** "Ceiling: synthetic evidence only (E4). Go needs human evidence graded E1–E3 and no open compliance condition.", the conditions (owner, evidence needed, due date; gating ones tagged GATING in destructive-ink), links to the evidence table and to "what would change our mind". Verdicts the engine downgraded are listed in the audit panel. |
| `EvidenceBadge` | readout pill `E4 · synthetic` (outline `border-strong`, text world-ink); tooltip lists the scale: E1 in-market behaviour · E2 incentive-aligned or choice-based human data with calibration · E3 uncalibrated human stated preference · E4 synthetic only · E5 analogs or expert judgment. Shown on the report's first screen and export header, every prediction row, every QuoteCard (compact `E4` beside "SIMULATED AGENT") and panel results. The first screen also carries the exact label "synthetic evidence: directional, best for comparing options, not for absolute market sizing". |
| Risk register | table: risk (event → consequence) · probability · impact · proximity · recoverability (ordinal dot meters, scales from ENGINE.md) · leading indicator · mitigation; template risk themes as chips "observed" (ink) / "not observed" (muted). |
| Compliance & certification gate | table: condition · status · source seed + as-of date. Status: **Met** (check, ink) · **Open** (circle-x, destructive) · **Unverified** (circle-alert, warning). Open and unverified rows sort first with a 3 px destructive or warning bar and the tag "Gating", never styled as follow-ups; they also appear in the verdict banner. |
| "What would change our mind" | new Callout variant `pivot`: 3 px `foreground` rule on `card`; lists concrete observations with thresholds and the verdict they would cause ("A calibration panel shows club-player intent below 15% → No-go"), plus "Biggest untested assumption" and whether simulation, panels and the numeric-only baseline agree. |

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ HEADLINE PREDICTIONS · n = 3 replicas × 80 agents                       [ Markdown ] [ CSV ] │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Metric                Median 10–90% band                  Confidence      Basis       Grade  │
│ Intent, club players  27%    ·····[■■■■|■■]··· 23–31%     Moderate · 0.62 §4, Fig. 3  E4     │
│ Sentiment, all        +0.12  ······[■|■■■]···· +0.04–0.19 Low · 0.41 !    §3          E4     │
│ Share of voice, Day 8 38%    ····[■■■|■■■■]··· 31–44%     High · 0.81     §7, Fig. 6  E4     │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```
- **Predictions** (FR-RPT-07): metric · median · 10–90% band (inline range bar: 120 px `muted` track, band in `world` at 35%, median tick in `foreground`, plus readout text) · confidence (word + value; Low adds a warning icon and "Treat as directional") · basis (section/figure links) · grade (`EvidenceBadge` compact). Base line under the table: "n = 3 replicas × 80 agents".
```text
┌─────────────────────────────────────────────────────────┐ ┌─ LIFT · intent vs A ─────────────┐
│ LIFT vs A · $199 · paired n = 3    [ Markdown ] [ CSV ] │ │              −50%       0        │
├─────────────────────────────────────────────────────────┤ │               ┆         ┆        │
│ Metric     B · $219              C · $239               │ │ B $219              ├●─┤┆        │
│ Intent     −13% [−22, −4]        −39% [−47, −30]        │ │ C $239         ├●─┤     ┆        │
│ Sentiment  −0.09 [−0.15, −0.02]  −0.25 [−0.31, −0.18]   │ │ B aware.              ├─○┤       │
│ Awareness  ≈ no clear difference  ≈ no clear difference │ │ ○ band includes 0: no difference │
│ Ranking on intent: A > B > C                            │ └──────────────────────────────────┘
└─────────────────────────────────────────────────────────┘                                     
```
- **Comparison mode** (FR-CMP-02…04): every cell is relative lift vs the chosen baseline variant with its band: a ratio (%) for rates and shares, an absolute delta for sentiment, E-I and Gini, with signed bands written in brackets ("−13% [−22, −4]"). A difference counts only when the band excludes 0 **and** exceeds the numeric-only baseline's difference; otherwise the cell reads "≈ no clear difference" in muted ink and the `lift` chart draws a hollow dot. Groups from different worlds or world versions carry an "unpaired" chip (warning). The `lift` chart is a forest plot: one row per variant, zero line `viz-axis`, band as a 6 px rounded bar at 35% of the series color, median as an 8 px dot with a surface ring; the focused variant is signal, others `viz-other`. Ranking line: "A > B > C on intent" or "No variant is distinguishable on intent."
- **Audit panel `AuditRail` ("How this report was built", FR-RPT-15)**: evidence-pack statistics (posts, rounds, replicas, narratives, interviews) · models and versions · seeds · sections (written, failed, retried) · citations kept/dropped (expandable list) · dropped charts · verdict downgrades · numeric-only baseline comparison (`baselineCompare` small multiples per metric: hybrid median + band in world vs the numeric-only line in `viz-other`; a metric whose difference lies inside the band is flagged "No added signal" with a warning icon) · elapsed time · cost (actual vs estimate). Placement: ≥ 1280 a collapsible **right rail** (22 rem, replaces the margin column while open, sidenotes then render inline; collapsed = a 44 px tab with the vertical label and counts; state remembered per browser); 1024–1279 a right sheet; < 1024 an **accordion at the end** of the report; print appends it expanded.
- **Exports** (FR-EXP-01…03): every report table (verdict evidence, predictions, lift, risk register, compliance gate, panel responses) has a caption-row toolbar `[Markdown]` (copies the table as Markdown; toast "Table copied as Markdown") and `[CSV]` (downloads `report-3f2a-predictions.csv`). The report-level Export menu keeps the Markdown file and Print/PDF; CSV is also on EntityList and AgentTable.

### 11.5 Scenario hub
```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ World v2 (current) ▾ · rebuilt Oct 18 · v1 used by Runs A, B                   [ + New run ] │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Run       World Status               Schedule       Repl. Agents Cost                        │
│ A · $199  v1    ✓ 3 of 3 completed   launch-week·16 3     80     $0.66  [Create variant] [⋯] │
│ B · $219  v1    ● 1 of 3 · R07/16    launch-week·16 3     80     $0.41  [⋯]                  │
│ C · $239  v2    ✓ 3 of 3 · unpaired  launch-week·16 3     80     $0.64  [Create variant] [⋯] │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```
- **Create variant** (row action and run-group header): opens New run prefilled with the group's preset, schedule, replicas, max active, cap, events and world variables; the variant label is empty and focused, the varied world variable (e.g. price) is highlighted, and "Pair with A (same base seed 1000), recommended" is checked by default (paired replicas). Unchecking it shows "Comparisons with A will be unpaired."
- **World versions**: when a world is rebuilt or regenerated after runs, the World tab header shows a version menu "World v2 (current) ▾" listing each version with date, reason (rebuilt after an edit, regenerated with a new seed) and the runs that used it; opening an older version shows a `world-wash` read-only strip "World v1 (read-only), used by Runs A and B." The Runs table gains a World column (v1, v2); runs on different versions are unpaired.

### 11.6 Interviews `/runs/[groupId]/interview` and price charts
- Header: replica selector (`ReplicaSwitcher`, default index 0, "Replica 1"), and the note "Silent: interviews never change agents or the run." Agent cards show the final state for the selected replica; `?replica=0&agent=<id>`.
- Panel builder: replica · agents (all, per-segment quotas, random k) · questions from the 14-module bank or custom · answer types scale, yes/no, choice, open, price_psm, price_gg · estimate. Results note "Agents answer in words first; each answer is then mapped to the scale." Every mapped value shows its source text on hover or focus.
```text
┌─ PSM · Price sensitivity ────────────────────┐ ┌─ GABOR-GRANGER ─────────────────────────────┐
│ n = 74 · 6 excluded (out of order)           │ │ Would buy at price (D(p), % of agents)      │
│ 100%┤╲╲ too cheap          too expensive ╱╱  │ │ 60%┤●──●──●                                 │
│     │ ╲ ╲ bargain   getting expensive ╱ ╱    │ │    │        ●──●                            │
│     │  ╲ ╲░░░░●IPP░░░░░░░░░░░●PME ╱          │ │    │              ●──●   (markers = ladder) │
│     │   ●PMC ░░░ ●OPP ░░░░░░░░░╱             │ │ Revenue index p·D(p)                        │
│   0%┼──────┬──────────┬──────────┬────       │ │    │      ▆  ▇  █  ▇  ▅                     │
│     $149   $199    ┆ $249       $299         │ │    │   ▄  ▆  ▇ [█] ▇  ▅  peak $249 = signal │
│ range PMC–PME = world-wash · ┆ tested $219   │ │    └──$179 $199 $219 $249 $279 $299         │
└──────────────────────────────────────────────┘ └─────────────────────────────────────────────┘
```

| Chart (`kind`) | Form | Colors | Annotations |
|---|---|---|---|
| PSM (`priceSensitivity`) | four cumulative lines on a $1 grid; too cheap and bargain fall, getting expensive and too expensive rise; y share 0–100%, x price | ordinal world ramp: too cheap `viz-seq-3`, bargain `viz-seq-4`, getting expensive `viz-seq-6`, too expensive `viz-seq-7` (dark steps in dark scopes); end labels always on (relief rule) | PMC, OPP, IPP, PME as 8 px signal dots labelled "OPP $214"; acceptable range PMC–PME as a `world-wash` band; tested price as a `viz-axis` hairline; subtitle "n = 74 · 6 excluded (out of order)"; caption states the crossing convention (GLOSSARY) |
| Gabor-Granger (`gaborGranger`) | two panels sharing the price axis, never a dual axis: top demand D(p) (% who would buy; line with markers at the 3–8 ladder prices); bottom revenue index p·D(p) (columns ≤ 24 px) | top `foreground` (`world-glow` in dark scopes); bottom `viz-seq-5` with the peak column in signal; by segment the top panel shows ≤ 4 segment lines (categorical, end labels), more → small multiples | "Revenue peak $249"; tested price hairline; n per ladder step in the table view |

Mobile fragments (run header · report first screen · interview header):
```text
┌────────────────────────────┐  ┌────────────────────────────┐  ┌────────────────────────────┐
│ ● Running · 1 of 3 done    │  │ ●●●○ Conditional go        │  │ INTERVIEWS · RUN B         │
│ R08/16 · Day 3 · morning   │  │ [ E4 · synthetic ]         │  │ Replica 1 of 3 ▾           │
│ Rep 1 ■■■■■■■■■■■■■■■■     │  │ Ceiling: E4 only           │  │ Silent: agents unchanged   │
│ Rep 2 ■■■■■■■■■▣······     │  │ Conditions (2) ▾           │  │ [⌕ Search agents ]         │
│ Rep 3 ■■■■■■■■▣·······     │  │ …                          │  │ ◍ Dana Ruiz ■ Club         │
│ Feed ▾ · Replica 2 of 3 ▾  │  │ How this was built ▾       │  │ ◍ Lee Park  ■ Rec          │
└────────────────────────────┘  └────────────────────────────┘  └────────────────────────────┘
```

### 11.7 New components (placement per §10.1)
`components/`: `EvidenceBadge`, `ReplicaSwitcher`, `TableExport` (Markdown + CSV). `components/charts/`: `LiftChart`, `GaborGrangerChart`, `BaselineCompare`, band support in `TrajectoryChart`. `features/runs/components`: `ReplicaLanes`, `PresetCards`, `ScheduleEditor`, `ReplicaSlider`. `features/reports/components`: `VerdictBanner`, `RiskRegister`, `ComplianceGate`, `AuditRail`, `LiftTable` (replaces the absolute ComparisonTable cells). `features/world/components`: `WorldVersionMenu`. New colors: none; every element above uses existing tokens.

### 11.8 Phase 4 implementation decisions (2026-10-18)
Recorded before the Phase 4 UI code (CONVENTIONS §17, docs-first). Source: `docs/plans/2026-10-18-phase-4-ui.md` §0.4–§0.5. Where a decision below narrows a line in §1–§11.7, this table states the implemented behaviour; tokens and components stand.

| Id | Decision | Why |
|---|---|---|
| PD-01 | Keep `@import "shadcn/tailwind.css"` after `tw-animate-css` | the generated Base UI primitives use its `data-open:`, `data-closed:`, `data-checked:`, `data-active:` variants; it defines no colour tokens |
| PD-02 | Add `--font-heading` (alias of the serif stack) to `@theme inline` | `CardTitle`, `DialogTitle`, `SheetTitle` use `font-heading`; panel and drawer titles are serif in the spec |
| PD-03 | `app/globals.css` is the §3.10 block verbatim plus a marked "Phase 4 additions" tail, and is listed in `.prettierignore` | keeps the file diffable against the spec (docs-first token edits) and keeps `pnpm format:check` green |
| PD-04 | ChartSpec `type` → component: `trajectory` → TrajectoryChart · `distribution` → DistributionChart · `share_of_voice` → ShareOfVoiceChart · `segment_bars` → LiftChart in level mode (one row per segment, median dot + band, no zero line) · `lift` → LiftChart (forest plot, zero line) · `psm` → PsmChart · `demand` → DemandCurveChart; anything else → "Chart unavailable" + table | G7; medians with bands per category read best as dots with bands; no heatmap kind exists in the schema (YAGNI) |
| PD-05 | File names: `components/charts/psm-chart.tsx` (`PsmChart`, FOLDER_STRUCTURE's `price-sensitivity-chart.tsx`), `demand-curve-chart.tsx` (`DemandCurveChart`, UI §11.7 `GaborGrangerChart`), `ranked-bar-chart.tsx` shared by share of voice and panel choice results | the brief's names; one main component per file |
| PD-06 | `Callout`, `EvidenceBadge`, `ReplicaSwitcher`, `TableExport`, `SegmentedControl`, `NativeSelect`, `PresetCards` live in `components/shared/` | each is used by two or more features (features never import each other) |
| PD-07 | AppShell (masthead with breadcrumb trail + `<main id="main">`) is rendered **by each page**; the root layout holds providers, the skip link, route focus and the Toaster | breadcrumbs need page data; no client context, no flash, SSR-correct |
| PD-08 | Polling: pure cadence rules in `lib/utils/polling.ts`; one SWR hook `usePolledResource` (snapshot routes) and one `useIncrementalPoll` (posts, logs) in `components/shared/`; feature hooks are thin wrappers | API §1.4 rules written once |
| PD-09 | AgentTable = pure `selectAgents()` + `@tanstack/react-virtual` above 100 rows, not TanStack Table | ≤ 300 rows × 8 columns need no table engine; one dependency instead of two |
| PD-10 | LiveFeed is virtualized with `@tanstack/react-virtual` (`measureElement`); new posts are inserted only while "Follow live" is on and the list is at the top, otherwise the "↑ N new posts" pill counts them | P5: scroll position is never stolen |
| PD-11 | Single-value filters (type, sort, schedule, mobile replica) use a token-styled native `<select>` | accessible and mobile-native; Base UI Select stays available |
| PD-12 | Round label: "Day d · part" from the round start (morning 06–11:59, afternoon 12–17:59, evening 18–21:59, night 22–05:59); rounds ≥ 24 h → "Day d" or "Days d–e" with e = d + round(h/24) − 1 | UI §11.2 table, made computable |
| PD-13 | `shortId(id)` = last 4 hex chars | G3 |
| PD-14 | Mock banner and dependency banners use env-derived checks only (no I/O per render); live health is on `/settings` | a page render must not run three 2 s health probes |
| PD-15 | Playwright: port 3100, `outputDir: test-results/artifacts` so `test-results/screens/` survives runs; screenshots via one parametrized `tests/e2e/screens.spec.ts` (`SCREENS=/a,/b`) | TESTING §4.3; Playwright cleans its `outputDir` before each run |
| PD-16 | Fixture ids start with `fx-` and resolve only when `USE_FIXTURES=1`; Lane B's actions reject them (`IdParams` wants a UUID → `VALIDATION`), so a mutation in fixture mode shows the normal error toast | pages can be checked visually before the engine produces data; no fake writes and no Lane B edits |
| PD-17 | `/dev/ui` returns `notFound()` in production via `IS_DEV_UI_ENABLED` (`lib/config/app.ts`) | `process.env` is read only in `lib/config` (CONVENTIONS §13) |
| PD-18 | Component and hook tests run in happy-dom via a per-file `// @vitest-environment happy-dom` docblock; the default environment stays `node` | TESTING §2 (doc decision: happy-dom) without slowing pure tests |
| PD-19 | PSM line colours: ordinal world ramp (too cheap `viz-seq-3`, bargain `viz-seq-4`, getting expensive `viz-seq-6`, too expensive `viz-seq-7`) | §11.6 supersedes §7.1's ink/ink-2 |
| PD-20 | Single-series lines use `foreground` on paper (light and night) and `world-glow` in the observatory, including Gabor-Granger demand | §7.2 single-series rule; "dark scopes" in §11.6 read as observatory |
| PD-21 | Report body: Markdown via `react-markdown` + `remark-gfm` (no raw HTML); `[[P12]]` markers become citation links; `evidence[]` entries not cited in the body render as QuoteCards below the prose (≤ 3) | no hand-rolled Markdown; no quote shown twice |
| PD-22 | Panel "open" results show representative answers per segment (EN §18.3); no theme bars | the engine computes no themes |
| PD-23 | "Try an example" with a live provider shows an inline confirm with the static cost band (preset typical cost × variant count) before calling `tryExampleAction(key, { confirmLiveCost: true })` | FR-EX-03 without a new estimate endpoint |
| PD-24 | Hub tab state is `?tab=`; run page `?replica=<index>&post=<id>` (the post opens in the thread sheet); wizard draft `?draft=<id>&step=<n>`; autosave through `updateScenarioAction`, no localStorage | URL as state; drafts survive reloads (FR-SCN-03) |
| PD-25 | SegmentBar labels always sit in the legend row under the bar (swatch, name, share), never inside slices | slices under ~8% cannot hold a label; one rule at every width |
| PD-26 | Dashboard stats read "N scenarios · $X total"; a scenario with a built world reads "Ready" | G9 |
| PD-27 | Checkboxes, radios and disclosure are native `<input>` and `<details>` elements styled with tokens (`accent-color: var(--primary)`) | accessible by default; no extra primitives |
| PD-28 | Hub tabs are links (`?tab=`) with ←/→/Home/End roving focus, not `role="tablist"` | URL state (PD-24) with native link semantics |
| PD-29 | AgentTable rows are focusable (`tabIndex={0}`; ↑/↓ move, Enter opens the persona drawer) | virtualized rows cannot rely on the tab order of cells |
| PD-30 | Page data = Lane B queries composed in each page's own `load()`; FOLDER_STRUCTURE's composite names (`getRunGroupPage`, `getReport`, `getInterviewWorkspace`) are not built — Phase 3 ships the parts | no Lane C query files; one place per page owns its data shape |
| PD-31 | ChartSpec data: R23 `series` keys → TrajectoryChart and segment levels; `lift:<metric>` → the report's `lifts` table (read server-side from R24 `table=lifts`); `psm:<q>` / `gg:<q>` → the baseline group's completed price panel (R28); `hist:` and `sov:` → "Chart unavailable" until Lane B serves those tables (G14), then DistributionChart / ShareOfVoiceChart per PD-04 | UI §7.5 "never guess a chart"; every source is a Lane B query |
| PD-32 | Comparison cells use the engine's lift classification (EN §15); the numeric-only check shows in the audit rail as "No added signal" | one rule in one place (Lane A) |
| PD-33 | Verdict conditions of kind `compliance` are tagged GATING; no due dates are shown | the Verdict schema has owner but no due date (G5) |
| PD-34 | The report TOC lists UI §11.4's 14 memo entries: the compliance gate renders from `risks.complianceConditions` after the risk register, "what would change our mind" from `verdict.whatWouldChangeOurMind` after the recommendations | EN §17.2 has 12 sections; the UI splits two subsections out |
| PD-35 | Cross-feature composition happens in `app/` (nothing imports another feature, FOLDER_STRUCTURE §12.3): the wizard's seeds step is a render slot filled by `app/scenarios/new/wizard-client.tsx`; the hub tab switch is `app/scenarios/[id]/hub-panel.tsx`; another feature's component or action reaches a feature component as a prop (`RunControls writeReport`, the Runs tab's `worldHeader`) | keeps features independent without a shared "god" module |
| PD-36 | Interview agent cards and the chat header show baseline values labelled "Baseline" | no per-replica final agent state is served (G11) |
| PD-37 | Panel CSV exports are built in the browser from R28 (`include=answers`) | R24's `panel-summary` / `panel-responses` tables need a report id |
| PD-38 | Settings shows the caps `MAX_REPLICA_COST_USD`, `MAX_RUN_GROUP_COST_USD` and `MAX_CONCURRENT_RUNS` (default 3) from `getEnv()` | coordinator canonical names; the health report carries no caps (C8) |
| PD-39 | System banners are computed once in `app/layout.tsx` from env (`bannersFor`) and render above the masthead; the masthead's "Mock" chip is CSS-only (`in-data-[mock=true]:` on `<body data-mock>`) | FR-SET-03 and FR-MOCK-06 on every page without props, context or I/O per render |
| PD-40 | Relief rule, implemented: the sub-3:1 light slots (saffron 4, persimmon 6) keep their place in the slot order (moving them would break the CVD-adjacency search of §3.3) and are guaranteed a direct label instead — `needsDirectLabel(color)` in `components/charts/palette.ts`; TrajectoryChart labels every series up to 4 and, above 4, still labels the series in those slots; bars carry value labels and SegmentBar its legend row (PD-25) | T4.1 review U3 |
| PD-41 | PD-17 amended: `/dev/ui` is served by dev servers and, from a production build, only when `ENABLE_DEV_UI=1`; the Playwright web server sets it, so the gallery's a11y and screenshot specs run in CI (`next start`) and a 404 fails them | T4.1 review U1 |
| PD-42 | Table exports (CSV and Markdown copy) write the raw number of numeric columns (their `sortKey` field: `0.27`, not `27%`); display strings stay on screen. Price tables come from `psmTable` (curve rows, PMC/OPP/IPP/PME rows, acceptable range) and `demandTable` (with a Peak column) | T4.1 review U2, U5 |
| PD-43 | The root layout reads the per-request nonce from the `x-nonce` request header set by `proxy.ts` and passes it to next-themes' inline script (pages become dynamic, ARCHITECTURE §10.6). The policy keeps `style-src 'unsafe-inline'`, so React style attributes and Sonner's injected stylesheet need no nonce | T4.2 coordinator note |
| PD-44 | Every page renders `app/_chrome/page-shell.tsx` (`PageShell`), which wraps `AppShell` and passes the masthead "Today $x.xx" CostBadge from `getSpendSummary`; a ledger that cannot be read hides the badge, not the page. `/access` and the error and loading shells use the plain `AppShell` (no data before sign-in) | `components/` never imports a feature; the composition belongs to `app/` (PD-35) |
| PD-45 | Cut-over (T4.7.5): every `contract-stub`, `stub-actions`, `fixtures*`, the fixtures interview route and `USE_FIXTURES` are deleted; per-feature `page-data.ts` re-exports the real DTOs and holds the page compositions; loaders live in `app/**/load.ts` and `app/_loaders/world-page.ts` (R11 read page by page, shared by the World tab and the interview picker). E2E specs seed real data through the public routes in mock mode (`tests/e2e/support/seed.ts`) | one source of truth for wire shapes; no flag in the product |
| PD-46 | `/access` (Phase 3 H9) is a plain-`AppShell` page with one code field posting to R32; a wrong code shows "That code didn’t work." and nothing else (FR-ACC-03); with the gate off it redirects home. The Playwright config starts a second `next start` server with `ACCESS_CODE` for `access.spec.ts` (CI, or `E2E_ACCESS=1` after a build) | the proxy redirects gated visitors there; the gate must be testable without changing the main e2e server |
| PD-47 | "Try an example" follows the `tryExampleAction` stage (`extracting`, `ready`, `building_world`, `running`): the toast names the stage and the visitor lands on the Runs tab only once the baseline run has started; the pipeline continues after the response and starts only the baseline variant (other variants are added from the run page) | the zero-setup inline worker stays responsive; the card says "for the baseline run", not "4 runs" |

**Open spec gaps** found while planning Phase 4. Each is worked around in the UI as stated; the owning lane resolves it in its spec first, then the UI drops the workaround.

| Id | Gap | Workaround in Phase 4 | Status | Owner |
|---|---|---|---|---|
| G1 | No query returns "spend today" for the masthead CostBadge (FR-COST-02) | `AppShell` takes an optional `cost` slot; the masthead badge stays hidden until Lane B ships a spend-today query (T4.7.2 wires it if the gate finds one) | closed (T3.3; masthead badge reads `getSpendSummary`) | Lane B |
| G2 | R23 carries no cited-post details (author, segment, sim time, platform, replica) for QuoteCard and the EN §17.6 link `/runs/<groupId>?replica=<n>&post=<id>` | mapper reads optional `citedPosts`; without it the card shows quote text, `post 3f2a` and a link to the baseline group without a replica | closed (T3.3; R23 `citedPosts` carries `runId` and `replicaIndex`; source links open the right replica) | Lane B |
| G3 | EN §17.6 prints `[post 3f2a]` from the **first** 4 hex chars; UUID v7 ids share that timestamp prefix, so every post would print the same id | `shortId()` uses the **last** 4 hex chars; the engine's Markdown export should import it from `lib/utils/format.ts` | open | Lane A |
| G4 | No panel cost estimate before start (FR-INT-03); R27 returns it only after creation | the builder states the size ("80 agents × 6 questions = 480 answers"); the cost appears after creation (R27 `estimate.usd`) in the results header; the command still refuses above `MAX_REPLICA_COST_USD` (ARCHITECTURE §10.7) | closed (T3.3; R27 `dryRun` feeds the builder estimate) | Lane B |
| G5 | `complianceConditions` is `{ text, open }`: no "unverified" status, source seed or as-of date (UI §11.4) | `open` → "Open · Gating"; not open → "Met"; source column "—" | open | Lane A |
| G6 | J1 asks for "advanced: random seed" but R1/R4 accept no `seed` | wizard shows the scenario seed read-only ("Change it per run as the base seed") | open | Lane B |
| G7 | ChartSpec differs: UI §7.5 (`kind`, `priceSensitivity`, `gaborGranger`, `heatmap`, `statRow`) vs EN §17.9 (`type`: trajectory, distribution, share_of_voice, segment_bars, lift, psm, demand) | the renderer follows the Zod schema Lane A ships (EN §17.9); mapping in PD-04 | open | Lane A |
| G8 | R15 needs a `worldId`; the wizard has no world yet | wizard summary shows the chosen preset's typical cost band (UI §11.1 table); the New run sheet shows the computed estimate | open | Lane B |
| G9 | `ScenarioSummaryDto` has no run counts, world status or progress for the dashboard card meta (UI §6.1) | cards show template, status, last run group and cost (PD-26) | open | Lane B |
| G10 | The knowledge graph marks no subject entity (UI §6.3 centres the product) | the highest-salience `product` node is the subject; none → no centring | open | Lane A |
| G11 | No per-run agent state, so the persona drawer cannot show "stance by run" | the drawer shows baseline values and links to Interviews | open | Lane A + B |
| G12 | `PostDto` has no title, so forum threads (UI §5.4) cannot show one | forum cards show community, author and body; no title line | closed (T3.3; `PostDto.title` on forum roots) | Lane A |
| G13 | `loadExamplesAction`, `tryExampleAction`, `resetExampleAction` are not built in Phase 3 (Phase 3 H7) | T4.7.3 gates on them; until they exist "Try an example" opens the wizard pre-filled from the example's template | closed (T3.3; "Try an example" runs `tryExampleAction`) | Lane B |
| G14 | R23 `series` holds only `evidencePack.series` (Phase 3 `referencedSeries`), not the derived tables EN §17.9 names (`hist:`, `sov:`, `lift:`, `psm:`, `gg:`) nor `lifts`, although API R23 says every chart renders without another request | PD-31: lifts from R24's CSV, price charts from R28, `hist:`/`sov:` charts show "Chart unavailable" until Lane B adds them | closed (T3.3; R23 `series` is `ChartSourcesDto`) | Lane B |
