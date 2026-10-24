import { SCENARIO_TEMPLATE_IDS, type ScenarioTemplate } from "@/lib/engine/schemas/enums";
import type { ScenarioSettingsPatch } from "@/lib/engine/schemas/scenario";

/** Pure state of the 3-step wizard (UI §6.2, §11.1); the components only render it and dispatch actions. */
export const WIZARD_STEPS = ["Question & template", "Seeds", "Population"] as const;
export const QUESTION_MIN = 20;
export const QUESTION_MAX = 300;
export const POPULATION = { min: 20, max: 300, step: 10 } as const;
export const PRESET_SIZES = { quick: 40, standard: 80, thorough: 150 } as const;
/** ScenarioSettings rules (lib/engine/schemas/scenario.ts): 4–8 segments, descriptions of 20+ characters. */
export const SEGMENT_COUNT = { min: 4, max: 8 } as const;
export const SEGMENT_DESCRIPTION_MIN = 20;
const PERCENT = 100;

export type PresetId = keyof typeof PRESET_SIZES;
export type SegmentSource = "seeds" | "library" | "user";
export type UserSegment = Readonly<{
  key: string;
  name: string;
  share: number;
  description: string;
}>;
export type WizardStep = 0 | 1 | 2;
export type WizardState = Readonly<{
  step: WizardStep;
  scenarioId: string | null;
  question: string;
  template: string;
  preset: PresetId | "custom";
  populationSize: number;
  segmentSource: SegmentSource;
  libraryShares: Readonly<Record<string, number>>;
  userSegments: readonly UserSegment[];
  savedAt: string | null;
}>;
export type WizardAction =
  | { type: "question"; value: string }
  | { type: "template"; value: string }
  | { type: "preset"; value: PresetId }
  | { type: "populationSize"; value: number }
  | { type: "segmentSource"; value: SegmentSource }
  | { type: "libraryShares"; value: Readonly<Record<string, number>> }
  | { type: "userSegments"; value: readonly UserSegment[] }
  | { type: "saved"; scenarioId: string; at: string }
  | { type: "go"; step: WizardStep };

export function initialWizardState(seed: Partial<WizardState> = {}): WizardState {
  return {
    step: 0,
    scenarioId: null,
    question: "",
    template: "",
    preset: "standard",
    populationSize: PRESET_SIZES.standard,
    segmentSource: "seeds",
    libraryShares: {},
    userSegments: [],
    savedAt: null,
    ...seed,
  };
}

const clampSize = (n: number): number =>
  Math.min(
    POPULATION.max,
    Math.max(POPULATION.min, Math.round(n / POPULATION.step) * POPULATION.step),
  );

function withSize(state: WizardState, value: number): WizardState {
  const populationSize = clampSize(value);
  const keeps = state.preset !== "custom" && PRESET_SIZES[state.preset] === populationSize;
  return { ...state, populationSize, preset: keeps ? state.preset : "custom" };
}

export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case "question":
      return { ...state, question: action.value };
    case "template":
      return { ...state, template: action.value };
    case "preset":
      return { ...state, preset: action.value, populationSize: PRESET_SIZES[action.value] };
    case "populationSize":
      return withSize(state, action.value);
    case "segmentSource":
      return { ...state, segmentSource: action.value };
    case "libraryShares":
      return { ...state, libraryShares: action.value };
    case "userSegments":
      return { ...state, userSegments: action.value };
    case "saved":
      return { ...state, scenarioId: action.scenarioId, savedAt: action.at };
    case "go":
      return { ...state, step: action.step };
  }
}

export function questionError(question: string): string | null {
  const length = question.trim().length;
  return length < QUESTION_MIN || length > QUESTION_MAX
    ? "Write a question of 20–300 characters."
    : null;
}

const total = (shares: readonly number[]): number => shares.reduce((sum, share) => sum + share, 0);
const outsideCount = (n: number): boolean => n < SEGMENT_COUNT.min || n > SEGMENT_COUNT.max;

function userSegmentBlocker(segments: readonly UserSegment[]): string | null {
  if (outsideCount(segments.length)) return "Define 4–8 segments.";
  if (segments.some((segment) => !segment.name.trim())) return "Name every segment.";
  if (segments.some((segment) => segment.description.trim().length < SEGMENT_DESCRIPTION_MIN)) {
    return "Describe every segment in at least 20 characters.";
  }
  const sum = total(segments.map((segment) => segment.share));
  return sum === PERCENT ? null : `Segments must total 100% (now ${sum}%).`;
}

function libraryBlocker(shares: Readonly<Record<string, number>>): string | null {
  const values = Object.values(shares);
  if (outsideCount(values.length)) return "Use 4–8 library segments.";
  const sum = total(values);
  return sum === PERCENT ? null : `Library shares must total 100% (now ${sum}%).`;
}

function segmentBlocker(state: WizardState): string | null {
  if (state.segmentSource === "user") return userSegmentBlocker(state.userSegments);
  if (state.segmentSource === "library") return libraryBlocker(state.libraryShares);
  return null;
}

/** The reason shown left of the disabled primary button (UI §5.2); null when the step may advance. */
export function nextBlocker(state: WizardState): string | null {
  const question = questionError(state.question);
  if (question) return question;
  if (!state.template) return "Pick a template.";
  return state.step === 2 ? segmentBlocker(state) : null;
}

/** The R4 settings patch; a custom preset is stored as standard (the run sheet edits the rest per run). */
export function toSettingsPatch(state: WizardState): ScenarioSettingsPatch {
  const preset = state.preset === "custom" ? "standard" : state.preset;
  return {
    populationSize: state.populationSize,
    segmentSource: state.segmentSource,
    defaultPreset: preset,
    ...(state.segmentSource === "library"
      ? { libraryShares: state.libraryShares as ScenarioSettingsPatch["libraryShares"] }
      : {}),
    ...(state.segmentSource === "user"
      ? {
          userSegments: state.userSegments.map(({ name, share, description }) => ({
            name,
            share,
            description,
          })),
        }
      : {}),
  };
}

const TEMPLATE_IDS: readonly string[] = SCENARIO_TEMPLATE_IDS;

/** The wizard keeps the template as a plain string (empty = none yet); the API wants the enum. */
export function asTemplate(value: string): ScenarioTemplate | undefined {
  return TEMPLATE_IDS.includes(value) ? (value as ScenarioTemplate) : undefined;
}

export type AutosavePatch = Readonly<{
  question?: string;
  template?: ScenarioTemplate;
  settings: ScenarioSettingsPatch;
}>;

/**
 * What autosave may send now: R4 re-validates the merged settings, so an unfinished segment choice is held back
 * (size and preset still save); an invalid question waits; question and template stop once they are locked.
 */
export function autosavePatch(
  state: WizardState,
  { questionLocked = false }: Readonly<{ questionLocked?: boolean }> = {},
): AutosavePatch {
  const full = toSettingsPatch(state);
  const settings =
    segmentBlocker(state) === null
      ? full
      : { populationSize: full.populationSize, defaultPreset: full.defaultPreset };
  if (questionLocked) return { settings };
  return {
    ...(questionError(state.question) === null ? { question: state.question.trim() } : {}),
    ...(asTemplate(state.template) ? { template: asTemplate(state.template) } : {}),
    settings,
  };
}

/** The editable bar's floor (components/charts/segment-shares MIN_SHARE); a new row starts there. */
const NEW_SEGMENT_SHARE = 3;

/** Adds an empty row whose share comes out of the largest segment, so the total stays where it was. */
export function withNewSegment(segments: readonly UserSegment[], key: string): UserSegment[] {
  const largest = segments.reduce<UserSegment | null>(
    (best, segment) => (best === null || segment.share > best.share ? segment : best),
    null,
  );
  const shrunk = segments.map((segment) =>
    segment === largest ? { ...segment, share: segment.share - NEW_SEGMENT_SHARE } : segment,
  );
  const share = largest ? NEW_SEGMENT_SHARE : PERCENT;
  return [...shrunk, { key, name: "", share, description: "" }];
}

/** Inline errors for one own-segment row; a description is judged only once something was typed. */
export function userSegmentFieldErrors(
  segment: UserSegment,
): Readonly<{ name?: string; description?: string }> {
  const description = segment.description.trim();
  return {
    ...(segment.name.trim() ? {} : { name: "Name this segment." }),
    ...(description.length > 0 && description.length < SEGMENT_DESCRIPTION_MIN
      ? { description: "At least 20 characters." }
      : {}),
  };
}

const LAST_STEP: WizardStep = 2;

/** `?step=` is 1-based in the URL (PD-24); anything else starts at the first step. */
export function stepFromParam(param: string | undefined): WizardStep {
  const step = Number(param) - 1;
  if (!Number.isInteger(step) || step < 0) return 0;
  return Math.min(step, LAST_STEP) as WizardStep;
}

type StoredScenario = Readonly<{
  id: string;
  question: string;
  template: string;
  updatedAt: string;
  settings: ScenarioSettingsPatch;
}>;

function presetOf(settings: ScenarioSettingsPatch): PresetId | "custom" {
  const preset = settings.defaultPreset ?? "standard";
  const size = settings.populationSize ?? PRESET_SIZES[preset];
  return PRESET_SIZES[preset] === size ? preset : "custom";
}

/** Draft restore: the wizard state of a stored scenario at the given step. */
export function stateFromScenario(scenario: StoredScenario, step: WizardStep): WizardState {
  const { settings } = scenario;
  return initialWizardState({
    step,
    scenarioId: scenario.id,
    question: scenario.question,
    template: scenario.template,
    preset: presetOf(settings),
    populationSize: settings.populationSize ?? PRESET_SIZES.standard,
    segmentSource: settings.segmentSource ?? "seeds",
    libraryShares: settings.libraryShares ?? {},
    userSegments: (settings.userSegments ?? []).map((segment, index) => ({
      key: `seg-${index + 1}`,
      ...segment,
    })),
    savedAt: scenario.updatedAt,
  });
}
