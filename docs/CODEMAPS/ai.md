# Codemap: AI layer

> Generated 2026-10-28 from 1bc6290 by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `lib/ai` - 32 source files (tests omitted).

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Entry point**: `createAiClient` (`structured.ts`) -> `structuredCall` with a required concurrency limiter (`concurrency.ts`), retry classes (`retry.ts`), two-invalid-replies-then-fallback policy, ledger rows via `calls.ts`, cost via `cost.ts` (`PRICE_TABLE`). Streaming chat: `stream.ts` `createChatStreamer`.
- **Provider selection** (`provider.ts`, `lib/config/models.ts`): `AI_PROVIDER` anthropic | openai | openrouter | mock; unset keys fall back to mock. Models per role: agent, analyst, writer. 5.5 models take no sampling parameters.
- **Mock provider** (`mock/*`): deterministic, seeded by `mockSeedKey`; one generator per purpose (knowledge, world, turn, analysis, panel). Mock output must be byte-identical across runs.
- **Prompts** (`prompts/*`): one builder per purpose with `PROMPT_VERSION` and snapshot tests in `prompts/__snapshots__`; all user/seed text goes through `untrusted()`; changing a prompt requires updating snapshots and bumping the version.
- **Errors**: failures throw `UpstreamAiError` with reason `output_invalid` (502), `provider_error` (502), `provider_unavailable` (503, retryable). No DB imports in this layer.
<!-- MANUAL:END -->

## Modules and key exports
- `lib/ai/calls.ts` - PROMPT_LOG_MAX_CHARS, toLlmCallRow, LlmCallSink, createLlmCallRecorder
- `lib/ai/concurrency.ts` - LIMITER_START, LIMITER_RAMP_MS, HARD_CONCURRENCY_MAX, Limiter, LimiterOptions, +1
- `lib/ai/cost.ts` - TokenPrice, PRICE_TABLE_VERSION, PRICE_TABLE, TokenUsage, priceFor, +4
- `lib/ai/issues.ts` - AiWarningCode, AiWarningSink, MAX_ISSUES, ISSUE_MAX_CHARS, EMPTY_REPLY_ISSUE, +6
- `lib/ai/mock/contexts.ts` - KgExtractMock, KgMergeMock, PopulationSpecMock, PersonaBatchMock, SeedPostsMock, +10
- `lib/ai/mock/generators/analysis.ts` - narrativeGroups, mockNarratives, quotable, mockReportSection, HUMAN_VALIDATION_CONDITION, +1
- `lib/ai/mock/generators/knowledge.ts` - mockKgExtract, trigramSimilarity, mockKgMerge
- `lib/ai/mock/generators/panel.ts` - PanelValue, panelValues, mockPanelAnswer, mockPanelMap, mockChatAnswer
- `lib/ai/mock/generators/turn.ts` - MOCK_POST_PROBABILITY, mockTurnState, mockAgentTurn, mockMemorySummary
- `lib/ai/mock/generators/world.ts` - mockPopulationSpec, mockPersonaBatch, mockSeedPosts
- `lib/ai/mock/index.ts` - mockGenerate, mockChatAnswer, panelValues, mockSeedKey
- `lib/ai/mock/phrases.ts` - FIRST_NAMES, LAST_NAMES, POSITIVE_LINES, NEGATIVE_LINES, NEUTRAL_LINES, +3
- `lib/ai/mock/seeded.ts` - mockSeedKey, mockRng
- `lib/ai/prompts/agent-turn.ts` - PROMPT_VERSION, ITEM_CHARS, TurnPromptItem, TurnPromptReply, TurnMockNumbers, +5
- `lib/ai/prompts/interview-chat.ts` - PROMPT_VERSION, buildInterviewInstructions
- `lib/ai/prompts/kg-extract.ts` - PROMPT_VERSION, ENTITY_TYPE_GUIDE, buildExtractionPrompt
- `lib/ai/prompts/kg-merge.ts` - PROMPT_VERSION, MergeSide, buildMergePrompt
- `lib/ai/prompts/memory-summary.ts` - PROMPT_VERSION, MemorySummaryPromptInput, buildMemorySummaryPrompt
- `lib/ai/prompts/narratives.ts` - PROMPT_VERSION, NarrativesPromptInput, buildNarrativesPrompt
- `lib/ai/prompts/panel-answer.ts` - PROMPT_VERSION, PanelPlan, answerIds, mockQuestions, buildPanelAnswerPrompt
- `lib/ai/prompts/panel-map.ts` - PROMPT_VERSION, buildPanelMapPrompt
- `lib/ai/prompts/persona-batch.ts` - PROMPT_VERSION, PersonaAgentDescription, buildPersonaPrompt
- `lib/ai/prompts/population-spec.ts` - PROMPT_VERSION, PopulationPromptInput, buildPopulationSpecPrompt
- `lib/ai/prompts/report-section.ts` - PROMPT_VERSION, ReportSectionPromptInput, buildReportSectionPrompt
- `lib/ai/prompts/report-summary.ts` - PROMPT_VERSION, ReportSummaryPromptInput, buildReportSummaryPrompt
- `lib/ai/prompts/seed-posts.ts` - PROMPT_VERSION, SeedPostPromptSlot, buildSeedPostsPrompt
- `lib/ai/prompts/shared.ts` - UNTRUSTED_RULE, UntrustedKind, escapeUntrusted, REF_MAX_CHARS, untrusted, +3
- `lib/ai/provider.ts` - createSdkWarningLogger, ModelResolver, createModelResolver, providerOptionsFor, toSystemMessages
- `lib/ai/retry.ts` - RetryClass, BackoffInfo, RetryOptions, MAX_BACKOFF_MS, retryAfterMs, +4
- `lib/ai/stream.ts` - StreamChatArgs, ChatStreamer, CHAT_ERROR_TEXT, createChatStreamer
- `lib/ai/structured.ts` - AiClientDeps, StructuredCallDeps, structuredCall, createAiClient, AiWarningCode, +1
- `lib/ai/types.ts` - SystemBlock, CallRef, LLM_ERROR_CODES, LlmErrorCode, LlmCallRecord, +5
