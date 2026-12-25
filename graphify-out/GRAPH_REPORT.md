# Graph Report - MiroFishParallelWorldSimulator  (2026-10-28)

## Corpus Check
- 814 files · ~0 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 5811 nodes · 17675 edges · 148 communities (147 shown, 1 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 166 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- lib/jobs/drivers (0)
- app/dev/ui (1)
- app/dev/ui (2)
- lib/engine/schemas (3)
- lib/engine/schemas (4)
- lib/ai/mock (5)
- lib/engine/schemas (6)
- lib/ai/prompts (7)
- features/scenarios/components (8)
- lib/engine/report (9)
- lib/utils/api.ts (10)
- components/charts/trajectory-chart.tsx (11)
- features/runs/components (12)
- lib/db/client.ts (13)
- lib/db/repositories (14)
- lib/db/schema (15)
- features/runs/components (16)
- features/interviews/results-model.ts (17)
- components/shared/confirm-dialog.tsx (18)
- lib/engine/schemas (19)
- lib/engine/report (20)
- lib/engine/social-graph (21)
- lib/db/repositories (22)
- features/knowledge/components (23)
- features/worlds/commands.ts (24)
- lib/jobs/functions (25)
- features/runs/components (26)
- lib/engine/report (27)
- lib/ingest/url-fetch.ts (28)
- lib/engine/report (29)
- lib/engine/schemas (30)
- lib/engine/schemas (31)
- components/ui/sheet.tsx (32)
- features/scenarios/schemas.ts (33)
- lib/engine/agents (34)
- lib/engine/rounds (35)
- lib/engine/runs (36)
- features/interviews/components (37)
- features/seeds/components (38)
- features/knowledge/graph-model.ts (39)
- lib/engine/schemas (40)
- lib/engine/knowledge (41)
- lib/engine/schemas (42)
- lib/engine/schemas (43)
- lib/engine/rounds (44)
- features/worlds/components (45)
- lib/ai/structured.ts (46)
- features/runs/plan.ts (47)
- components/charts/transforms.ts (48)
- features/scenarios/components (49)
- lib/config/env.ts (50)
- features/scenarios/components (51)
- lib/engine/runs (52)
- lib/engine/social-graph (53)
- lib/ai/stream.ts (54)
- lib/engine/metrics (55)
- features/interviews/components (56)
- features/seeds/commands.ts (57)
- app/dev/ui (58)
- features/reports/export-model.ts (59)
- features/reports/report-model.ts (60)
- lib/utils/errors.ts (61)
- lib/engine/interview (62)
- lib/utils/etag.ts (63)
- features/interviews/components (64)
- lib/ai/structured.test.ts (65)
- lib/utils/logger.ts (66)
- lib/ingest/parse (67)
- features/runs/commands.ts (68)
- lib/engine/interview (69)
- features/interviews/commands.ts (70)
- app/dev/ui (71)
- features/reports/comparison-model.ts (72)
- lib/db/repositories (73)
- lib/engine/rounds (74)
- lib/engine/rounds (75)
- app/dev/ui (76)
- features/reports/components (77)
- lib/ingest/parse (78)
- features/scenarios/components (79)
- lib/db/repositories (80)
- lib/engine/schemas (81)
- lib/ingest/parse (82)
- features/reports/export.ts (83)
- features/settings/view-models.ts (84)
- features/scenarios/components (85)
- features/reports/components (86)
- lib/ingest/detect.ts (87)
- lib/engine/schemas (88)
- app/scenarios/[id] (89)
- lib/utils/polling.ts (90)
- features/interviews/chat-model.ts (91)
- lib/db/repositories (92)
- lib/engine/rounds (93)
- lib/utils/format.ts (94)
- lib/db/repositories (95)
- features/settings/queries.ts (96)
- lib/utils/access-token.ts (97)
- features/reports/commands.ts (98)
- app/scenarios/[id] (99)
- features/interviews/panel-model.ts (100)
- lib/engine/schemas (101)
- features/reports/chart-data.ts (102)
- components/shared/cost-badge.tsx (103)
- lib/engine/rounds (104)
- lib/ai/issues.ts (105)
- lib/engine/agents (106)
- lib/engine/rounds (107)
- lib/ingest/parse (108)
- lib/ingest/parse (109)
- components/layout/system-banners.tsx (110)
- features/interviews/components (111)
- lib/engine/interview (112)
- lib/engine/interview (113)
- lib/ai/calls.ts (114)
- lib/ai/retry.ts (115)
- features/scenarios/components (116)
- lib/ai/mock (117)
- lib/engine/social-graph (118)
- lib/engine/hash.ts (119)
- lib/engine/constants.ts (120)
- features/reports/components (121)
- lib/db/repositories (122)
- lib/templates/example-library.ts (123)
- app/reports/[id] (124)
- features/reports/chart-sources.ts (125)
- components/shared/status-pill.tsx (126)
- features/interviews/components (127)
- lib/engine/rounds (128)
- lib/config/runtime.ts (129)
- lib/engine/interview (130)
- lib/ingest/chunk.ts (131)
- app/runs/[groupId] (132)
- features/access/access-model.ts (133)
- features/knowledge/queries.ts (134)
- components/charts/end-labels.tsx (135)
- lib/db/repositories (136)
- lib/engine/rounds (137)
- lib/jobs/inngest.ts (138)
- lib/db/reset-target.ts (139)
- app/fonts.ts (140)
- features/interviews/components (141)
- lib/ingest/parse (142)
- features/interviews/components (143)
- components/theming-guard.test.ts (144)
- lib/utils/csp.ts (145)
- components/ui/retheme.test.ts (146)

## God Nodes (most connected - your core abstractions)
1. `cn` - 208 edges
2. `must()` - 76 edges
3. `ValidationError` - 73 edges
4. `getRepositories()` - 65 edges
5. `truncate()` - 63 edges
6. `getEnv()` - 59 edges
7. `NotFoundError` - 56 edges
8. `Button()` - 53 edges
9. `formatPercent()` - 50 edges
10. `requireRow()` - 50 edges

## Surprising Connections (you probably didn't know these)
- `advanceExample()` --indirect_call--> `startExtraction()`  [INFERRED]
  app/actions/example-pipeline.ts → features/knowledge/commands.ts
- `useScheduleAxis()` --indirect_call--> `formatSimLabel()`  [INFERRED]
  app/dev/ui/_sections/charts.tsx → lib/utils/format.ts
- `BodyRow()` --calls--> `cn`  [EXTRACTED]
  components/charts/data-table.tsx → lib/utils/cn.ts
- `SortableHeader()` --calls--> `cn`  [EXTRACTED]
  components/charts/data-table.tsx → lib/utils/cn.ts
- `TileBody()` --calls--> `cn`  [EXTRACTED]
  components/charts/metric-tile.tsx → lib/utils/cn.ts

## Import Cycles
- 2-file cycle: `lib/jobs/driver.ts -> lib/jobs/runtime.ts -> lib/jobs/driver.ts`
- 3-file cycle: `lib/jobs/driver.ts -> lib/jobs/runtime.ts -> lib/jobs/drivers/inline.ts -> lib/jobs/driver.ts`
- 3-file cycle: `lib/jobs/driver.ts -> lib/jobs/runtime.ts -> lib/jobs/drivers/inngest.ts -> lib/jobs/driver.ts`
- 3-file cycle: `lib/db/repositories/index.ts -> lib/db/repositories/scenario-stats.ts -> lib/engine/schemas/dto.ts -> lib/db/repositories/index.ts`
- 4-file cycle: `lib/jobs/driver.ts -> lib/jobs/runtime.ts -> lib/jobs/drivers/inline.ts -> lib/jobs/failure.ts -> lib/jobs/driver.ts`
- 4-file cycle: `lib/jobs/driver.ts -> lib/jobs/runtime.ts -> lib/jobs/drivers/inline.ts -> lib/jobs/progress.ts -> lib/jobs/driver.ts`
- 4-file cycle: `lib/jobs/driver.ts -> lib/jobs/runtime.ts -> lib/jobs/drivers/inngest.ts -> lib/jobs/failure.ts -> lib/jobs/driver.ts`
- 4-file cycle: `lib/jobs/driver.ts -> lib/jobs/runtime.ts -> lib/jobs/drivers/inngest.ts -> lib/jobs/progress.ts -> lib/jobs/driver.ts`

## Communities (148 total, 1 thin omitted)

### Community 0 - "lib/jobs/drivers (0)"
Cohesion: 0.04
Nodes (68): DbOrTx, DispatchOptions, JobDriver, JobRuntime, ProgressReporter, StepContext, defaultScheduler(), InjectedStepFailure (+60 more)

### Community 1 - "app/dev/ui (1)"
Cohesion: 0.04
Nodes (66): EXPORT_COLUMNS, EXPORT_ROWS, FieldProps, OverlaysSpecimen(), SEGMENT_ROWS, SIZES, VARIANTS, BodyProps (+58 more)

### Community 2 - "app/dev/ui (2)"
Cohesion: 0.05
Nodes (79): bargain, Curve, gettingExpensive, GG_DEMAND, GG_LADDER, GG_PEAK, PSM_CURVES, PSM_POINTS (+71 more)

### Community 3 - "lib/engine/schemas (3)"
Cohesion: 0.03
Nodes (87): entityType, eventAuthorKind, interviewKind, interviewStatus, jobLevel, jobRefType, llmPurpose, llmRole (+79 more)

### Community 4 - "lib/engine/schemas (4)"
Cohesion: 0.05
Nodes (67): EventAuthorKindEnum, RunPreset, SchedulePreset, SubjectKindEnum, CommunitySchema, SegmentSchema, DefaultRunEventInput, DefaultRunEventSchema (+59 more)

### Community 5 - "lib/ai/mock (5)"
Cohesion: 0.05
Nodes (74): AgentTurnMock, InterviewChatMock, KgExtractMock, KgMergeMock, PanelAnswerMock, PanelMapMock, PanelMockAgent, PanelMockQuestion (+66 more)

### Community 6 - "lib/engine/schemas (6)"
Cohesion: 0.06
Nodes (68): GET, GET, GET, compose(), PostAuthor, ReplicaRounds, RunPageData, SentimentHistRow (+60 more)

### Community 7 - "lib/ai/prompts (7)"
Cohesion: 0.06
Nodes (63): MemorySummaryMock, AgentTurnPromptInput, buildAgentTurnPrompt(), cut(), factLines(), INSTRUCTIONS, ITEM_CHARS, itemLines() (+55 more)

### Community 8 - "features/scenarios/components (8)"
Cohesion: 0.05
Nodes (68): loadDraft(), metadata, NewScenarioPage(), one(), Params, WizardClient(), WizardClientProps, createScenarioAction() (+60 more)

### Community 9 - "lib/engine/report (9)"
Cohesion: 0.05
Nodes (68): ReportRecord, buildChartTables(), chartContext(), ChartPoint, ChartTable, ChartTables, EMPTY, groupTables() (+60 more)

### Community 10 - "lib/utils/api.ts (10)"
Cohesion: 0.05
Nodes (67): tryExampleAction(), TryExampleInput, POST, DashboardPage(), HANDLERS, Props, Result, retryPanelAction() (+59 more)

### Community 11 - "components/charts/trajectory-chart.tsx (11)"
Cohesion: 0.05
Nodes (71): compactTick, formatBandRange(), formatValue(), integer, isWhole(), isWholeUnit(), NICE_STEPS, niceTicks() (+63 more)

### Community 12 - "features/runs/components (12)"
Cohesion: 0.05
Nodes (63): Switch(), FeedEntry, FeedList(), FeedListProps, NEXT_KEYS, PREVIOUS_KEYS, ForumThread(), ForumThreadProps (+55 more)

### Community 13 - "lib/db/client.ts (13)"
Cohesion: 0.05
Nodes (59): LogLevel, closeDatabase(), createDatabase(), createPgliteDatabase(), createPostgresDatabase(), Database, DATABASE_KEY, DatabaseConfig (+51 more)

### Community 14 - "lib/db/repositories (14)"
Cohesion: 0.06
Nodes (70): firstOrThrow(), parseForWrite(), parseJson(), parseOptional(), appendChatTurns(), appendUserTurn(), createInterview(), findInterviewByRequestId() (+62 more)

### Community 15 - "lib/db/schema (15)"
Cohesion: 0.08
Nodes (53): resetRunRound(), RoundWindow, activeJobCount(), countWhere, DIRECT_TABLES, LastGroupJson, ledgerSum, OUTER_SCENARIO_ID (+45 more)

### Community 16 - "features/runs/components (16)"
Cohesion: 0.06
Nodes (61): dayTicks(), RunStatusValue, EventFlags(), EventTimeline(), EventTimelineProps, percentOf(), emptyIf(), MetricCharts() (+53 more)

### Community 17 - "features/interviews/results-model.ts (17)"
Cohesion: 0.06
Nodes (58): ShareOfVoice(), BarTone, describeDistribution(), DistributionRow, RankedBar, toShareOfVoiceBars(), BIN_CLASS, BINS (+50 more)

### Community 18 - "components/shared/confirm-dialog.tsx (18)"
Cohesion: 0.06
Nodes (46): ConfirmSection(), DeleteScenarioDemo(), pretendWork(), ConfirmAction, ConfirmDialog(), ConfirmDialogProps, ConfirmInline(), ConfirmInlineProps (+38 more)

### Community 19 - "lib/engine/schemas (19)"
Cohesion: 0.05
Nodes (65): asWireShape(), isRecord(), kept(), repairPopulationSpec(), SpecRepair, zodIssues(), capShares(), clamp01() (+57 more)

### Community 20 - "lib/engine/report (20)"
Cohesion: 0.06
Nodes (63): assembleStep(), auditInputs(), buildAudit(), Checked, checkSection(), citable(), citationEvents(), deterministicSection() (+55 more)

### Community 21 - "lib/engine/social-graph (21)"
Cohesion: 0.07
Nodes (59): mockSeedKey(), PROMPT_VERSION, NewAgentRecord, WorldRecord, personaCall(), callSettings(), modelLabel(), pad2() (+51 more)

### Community 22 - "lib/db/repositories (22)"
Cohesion: 0.04
Nodes (51): AgentPageFilter, checkedAgent(), CommunityRecord, escapeLike(), FollowRecord, getAgentsByIds(), insertFollows(), NewCommunityRecord (+43 more)

### Community 23 - "features/knowledge/components (23)"
Cohesion: 0.05
Nodes (49): OPTIONS, ThemeChoice, ThemeToggle(), Toaster(), TOKEN_STYLE, ObservatoryWindow(), ObservatoryWindowProps, SegmentedControl() (+41 more)

### Community 24 - "features/worlds/commands.ts (24)"
Cohesion: 0.07
Nodes (54): POST, POST, PATCH, allAgents(), log, ADR-0025, assertNoRunGroups(), assertNotBuilding() (+46 more)

### Community 25 - "lib/jobs/functions (25)"
Cohesion: 0.08
Nodes (47): stepNames, EngineContext, exampleDef(), ExampleRunGroupDraft, exampleRunGroups(), exampleSeed(), exampleSettings(), insertExample() (+39 more)

### Community 26 - "features/runs/components (26)"
Cohesion: 0.07
Nodes (50): Input(), AUTHOR_KINDS, EventScheduler(), RowProps, SchedulerProps, estimateLine(), ReplicaSlider(), SliderProps (+42 more)

### Community 27 - "lib/engine/report (27)"
Cohesion: 0.08
Nodes (54): NarrativeRecord, REPORT, aggregateGroup(), band(), bandsFor(), boundedQuantile(), finalRound(), ReplicaRounds (+46 more)

### Community 28 - "lib/ingest/url-fetch.ts (28)"
Cohesion: 0.06
Nodes (48): RFC-2765, RFC-8215, embeddedIPv4(), hextets(), IPV4_BLOCKED, IPV6_BLOCKED, isBlockedAddress(), isBlockedHostname() (+40 more)

### Community 29 - "lib/engine/report (29)"
Cohesion: 0.07
Nodes (52): bandRange(), buildPredictions(), confidenceWord(), DEFAULT_PICKS, METRIC_LABEL, predictionConfidence(), PredictionPick, SIGNED (+44 more)

### Community 30 - "lib/engine/schemas (30)"
Cohesion: 0.04
Nodes (55): CHART_COMPATIBLE_X, CHART_UNITS, CHART_X_KINDS, ChartContext, ChartResult, ChartSpec, ChartSpecLLMSchema, ChartSpecSchema (+47 more)

### Community 31 - "lib/engine/schemas (31)"
Cohesion: 0.06
Nodes (46): brandMentionsOf(), AgentAttributes, AgentBaseline, EMOJI_USE, handleBase(), INTEREST_FILLERS, Persona, PersonaBatchContext (+38 more)

### Community 32 - "components/ui/sheet.tsx (32)"
Cohesion: 0.07
Nodes (36): Masthead(), MastheadProps, MastheadMenu(), Wordmark(), isCurrentPath(), NavLink(), NavLinkProps, ThemeMenu() (+28 more)

### Community 33 - "features/scenarios/schemas.ts (33)"
Cohesion: 0.08
Nodes (47): DELETE, PATCH, GET, POST, ExampleKey, ExampleLoad, resetExamplesAction(), createScenario() (+39 more)

### Community 34 - "lib/engine/agents (34)"
Cohesion: 0.07
Nodes (47): PersonaAgentDescription, ACTOR_TONE, actorWritten(), agentRow(), agentsBatchStep(), batchIndices(), chunk(), Persona (+39 more)

### Community 35 - "lib/engine/rounds (35)"
Cohesion: 0.07
Nodes (47): PROMPT_VERSION, ExposureRecord, ReactionRecord, NewAgentStateRecord, RunEventRecord, SIM_CLOCK, NARRATIVES_PROMPT_VERSION, countEngagement() (+39 more)

### Community 36 - "lib/engine/runs (36)"
Cohesion: 0.09
Nodes (44): AnyDbFunction, BoundMethods, REGISTRY, Repositories, RunGroupRecord, RunRecord, isMockMode(), assertNever() (+36 more)

### Community 37 - "features/interviews/components (37)"
Cohesion: 0.06
Nodes (35): RetryableErrorDemo(), FeedbackSection(), digestOf(), RouteError(), RouteErrorProps, Callout(), CalloutProps, CalloutVariant (+27 more)

### Community 38 - "features/seeds/components (38)"
Cohesion: 0.07
Nodes (39): LINK, SAMPLE, SeedsSection(), addTextSeedAction(), addUrlSeedAction(), SeedDropzone(), SeedDropzoneProps, UploadPanel() (+31 more)

### Community 39 - "features/knowledge/graph-model.ts (39)"
Cohesion: 0.08
Nodes (42): CAT_SLOTS, ChartColors, read(), readChartColors(), SEQ_STEPS, useChartColors(), ElementSize, useElementSize() (+34 more)

### Community 40 - "lib/engine/schemas (40)"
Cohesion: 0.06
Nodes (46): SeedPostsMock, PostQuery, SeedPostBatchContext, Platform, cutToSentence(), Acc, AGENT_ACTION_TYPES, AgentAction (+38 more)

### Community 41 - "lib/engine/knowledge (41)"
Cohesion: 0.09
Nodes (43): SALIENCE_TYPE_WEIGHT, aliasesOf(), autoMergeable(), buildGraph(), byOrder(), Cluster, compareText(), digitSignature() (+35 more)

### Community 42 - "lib/engine/schemas (42)"
Cohesion: 0.09
Nodes (47): normalizePersonaBatch(), personaInterests(), normalizeChart(), normalizeCharts(), Canonical, count, Entity, KgExtractionContext (+39 more)

### Community 43 - "lib/engine/schemas (43)"
Cohesion: 0.04
Nodes (44): CostEstimateSchema, AGGREGATE, ATTRIBUTES, BAND, COST, DELTA, METRICS, PACK (+36 more)

### Community 44 - "lib/engine/rounds (44)"
Cohesion: 0.09
Nodes (38): AgentRecord, PostRecord, AgentStateRecord, sentimentWord(), splitPrefix(), interviewBlockC(), loadInterviewSubject(), BudgetParts (+30 more)

### Community 45 - "features/worlds/components (45)"
Cohesion: 0.07
Nodes (37): SegmentBar(), SegmentSlice, AgentRow(), DOTS, PriceDots(), RowProps, SegmentLookup, TIER_GLYPH (+29 more)

### Community 46 - "lib/ai/structured.ts (46)"
Cohesion: 0.08
Nodes (45): repairIssuesOf(), zodIssueLines(), abortCall(), assertCallLimits(), Attempt, attemptCall(), AttemptRecord, baseRecord() (+37 more)

### Community 47 - "features/runs/plan.ts (47)"
Cohesion: 0.08
Nodes (40): POST, GET, ACTIONS, defaultEventsOf(), PanelProps, plansOf(), PRESET_IDS, RunSetupPanel() (+32 more)

### Community 48 - "components/charts/transforms.ts (48)"
Cohesion: 0.07
Nodes (34): BodyRow(), BodyRowProps, ChartTable, DataTable(), HeaderProps, orderedRows(), SortableHeader(), SortState (+26 more)

### Community 49 - "features/scenarios/components (49)"
Cohesion: 0.07
Nodes (34): BoundaryHandle(), EditableSegment, EditorProps, HandleProps, KEY_DELTAS, Legend(), SegmentBarEditor(), SEGMENTS (+26 more)

### Community 50 - "lib/config/env.ts (50)"
Cohesion: 0.07
Nodes (38): AI_PROVIDERS, cleanSource(), DATABASE_DRIVERS, DatabaseDriver, DatabaseEnv, ENV_KEYS, EnvKey, EnvSource (+30 more)

### Community 51 - "features/scenarios/components (51)"
Cohesion: 0.11
Nodes (29): PresetCardsSpecimen(), SegmentEditorSpecimen(), SEGMENTS, TemplateRadioSpecimen(), ScenariosSection(), maxDuration, PresetCards(), PresetCardsProps (+21 more)

### Community 52 - "lib/engine/runs (52)"
Cohesion: 0.10
Nodes (37): costOf(), meanCost(), PRICE_TABLE, PRICE_TABLE_VERSION, priceFor(), projectBatchCost(), TokenPrice, TokenUsage (+29 more)

### Community 53 - "lib/engine/social-graph (53)"
Cohesion: 0.12
Nodes (32): mockRng(), generateMock(), sampleCommunities(), ActivityTierName, InfluenceTierName, failuresOf(), actorFollows(), addReciprocity() (+24 more)

### Community 54 - "lib/ai/stream.ts (54)"
Cohesion: 0.10
Nodes (34): buildRegistry(), createModelResolver(), ModelResolver, ProviderOptions, providerOptionsFor(), RealProvider, toSystemMessages(), CHAT_ERROR_TEXT (+26 more)

### Community 55 - "lib/engine/metrics (55)"
Cohesion: 0.09
Nodes (34): mean(), populationSd(), quantile(), shareOf(), sum(), gini(), Cascade, cascades() (+26 more)

### Community 56 - "features/interviews/components (56)"
Cohesion: 0.08
Nodes (33): needsDirectLabel(), RELIEF_SLOT_COLORS, segmentColor(), SeqStep, singleSeriesColor(), SegmentBarProps, Slice(), sliceLabel() (+25 more)

### Community 57 - "features/seeds/commands.ts (57)"
Cohesion: 0.10
Nodes (32): fileSources(), jsonSource(), maxDuration, parseForm(), POST, readSeedSources(), singleTitle(), DELETE (+24 more)

### Community 58 - "app/dev/ui (58)"
Cohesion: 0.09
Nodes (17): metadata, SECTIONS, ChartsSection(), HeadersSection(), PrimitivesSection(), StatusSection(), AppShell(), AppShellProps (+9 more)

### Community 59 - "features/reports/export-model.ts (59)"
Cohesion: 0.09
Nodes (33): RangeBar(), EvidenceGrade, BOM, csvCell(), exportValue(), mdCell(), neutralise(), TableColumn (+25 more)

### Community 60 - "features/reports/report-model.ts (60)"
Cohesion: 0.07
Nodes (32): AuditAccordion(), AuditPanel(), AuditPanelProps, ComplianceGate(), ComplianceGateProps, Recommendation, RecommendationList(), RecommendationListProps (+24 more)

### Community 61 - "lib/utils/errors.ts (61)"
Cohesion: 0.08
Nodes (32): advanceExample(), continueExample(), Deps, exampleRequestId(), log, readyScenario(), readyWorld(), scheduleAfterResponse() (+24 more)

### Community 62 - "lib/engine/interview (62)"
Cohesion: 0.13
Nodes (35): agent, gg, md, plan, answerIds(), buildPanelAnswerPrompt(), isMaxDiff(), mockQuestions() (+27 more)

### Community 63 - "lib/utils/etag.ts (63)"
Cohesion: 0.14
Nodes (28): GET, GET, GET, GET, GET, chatDto(), getInterviewView(), panelDto() (+20 more)

### Community 64 - "features/interviews/components (64)"
Cohesion: 0.09
Nodes (29): metadata, NotFound(), EvidenceBadge(), saveTextFile(), pillForPanelStatus(), StatusPill(), downloadCsv(), TableExport() (+21 more)

### Community 65 - "lib/ai/structured.test.ts (65)"
Cohesion: 0.08
Nodes (25): createLimiter(), createWaitQueue(), HARD_CONCURRENCY_MAX, Limiter, LIMITER_RAMP_MS, LIMITER_START, LimiterOptions, WaitQueue (+17 more)

### Community 66 - "lib/utils/logger.ts (66)"
Cohesion: 0.08
Nodes (24): createSdkWarningLogger(), readLogLevel(), APP_VERSION, createLogger(), errorFields(), HEAD_KEYS, isJsonConvertible(), isSensitive() (+16 more)

### Community 67 - "lib/ingest/parse (67)"
Cohesion: 0.11
Nodes (36): assertNotEncrypted(), assertStreamsWithinBudget(), checkDictionary(), corrupt(), declaresImage(), DELIMITERS, locateStreamDict(), mayFollowDictionary() (+28 more)

### Community 68 - "features/runs/commands.ts (68)"
Cohesion: 0.11
Nodes (26): POST, POST, POST, claimExtraction(), markExtractionFailed(), startExtraction(), StartExtractionResult, assertQueueRoom() (+18 more)

### Community 69 - "lib/engine/interview (69)"
Cohesion: 0.09
Nodes (26): AiWarningSink, buildInterviewInstructions(), PROMPT_VERSION, AiClient, LEDGER_RETRY_DELAY_MS, STEP_GUARD_LIMIT, InterviewRecord, chargeCall() (+18 more)

### Community 70 - "features/interviews/commands.ts (70)"
Cohesion: 0.12
Nodes (29): POST, POST, maxDuration, POST, assertChatContinues(), assertStarted(), chatTurn(), createPanel() (+21 more)

### Community 71 - "app/dev/ui (71)"
Cohesion: 0.11
Nodes (28): AWARENESS_SPARK, clamp01(), curve(), dayOf(), EMPTY_SERIES, EVENTS, LAUNCH_WEEK_HOURS, logistic() (+20 more)

### Community 72 - "features/reports/comparison-model.ts (72)"
Cohesion: 0.13
Nodes (25): LiftChartsSpecimens(), LIFTS, isHollow(), liftDomain(), LiftLike, liftText(), pct(), rankingLine() (+17 more)

### Community 73 - "lib/db/repositories (73)"
Cohesion: 0.09
Nodes (26): appendJobEvent(), appendStatusChange(), boundedData(), JOB_EVENT_DATA_MAX_BYTES, JobEventRecord, NewJobEventRecord, StatusChange, checked() (+18 more)

### Community 74 - "lib/engine/rounds (74)"
Cohesion: 0.08
Nodes (32): NewExposureRecord, ACTOR_INFLUENCE_WEIGHT, NARRATOR_INFLUENCE_WEIGHT, applyTarget(), buildTurnView(), CandidateLookups, Entry, handleFor() (+24 more)

### Community 75 - "lib/engine/rounds (75)"
Cohesion: 0.10
Nodes (32): affinity(), ageHours(), authorKey(), buildExposure(), byScore(), CandidatePost, composeFeed(), engagementOf() (+24 more)

### Community 76 - "app/dev/ui (76)"
Cohesion: 0.09
Nodes (24): Specimen(), SpecimenProps, BREAKDOWN, AGENTS, REPLICA_DOTS, SEGMENTS, STEPS, WorldBitsSection() (+16 more)

### Community 77 - "features/reports/components (77)"
Cohesion: 0.12
Nodes (20): EvidenceLike, linkCitations(), postHref(), refsIn(), SectionNote, uncitedQuotes(), QuoteCard(), QuoteCardProps (+12 more)

### Community 78 - "lib/ingest/parse (78)"
Cohesion: 0.10
Nodes (25): DEFAULT_LOG_LEVEL, EnvTunableKey, INGEST_LIMITS, JOB_LIMITS, NumericTunable, ROUTE_MAX_DURATION_S, SAFETY_MARGIN_S, STEP_BUDGET_S (+17 more)

### Community 79 - "features/scenarios/components (79)"
Cohesion: 0.13
Nodes (22): ScenarioCardsSpecimen(), Dashboard(), DashboardProps, NewScenarioLink(), RefreshWhileRunning(), ScenarioCard(), ScenarioCardProps, dashboardSamples (+14 more)

### Community 80 - "lib/db/repositories (80)"
Cohesion: 0.08
Nodes (23): assertCount(), assertSpend(), addGroupCostOfRun(), addRunCost(), claimDispatchSlots(), countActiveRuns(), DispatchClaim, NewRunRecord (+15 more)

### Community 81 - "lib/engine/schemas (81)"
Cohesion: 0.08
Nodes (30): PanelQuestionTypeEnum, baseQuestionId(), count, Distribution, inRange(), isStrictlyAscending(), MappedQuestion, MaxDiffResult (+22 more)

### Community 82 - "lib/ingest/parse (82)"
Cohesion: 0.17
Nodes (24): assertDirectory(), assertInflatesWithinBudget(), EntryStream, expandsTooFar(), findEndRecord(), isZip64(), listZipEntries(), parseDocx() (+16 more)

### Community 83 - "features/reports/export.ts (83)"
Cohesion: 0.10
Nodes (26): GET, cachedMarkdown(), csvTable(), ExportFile, exportReport(), LIFTS, liftsCsv(), NOT_READY (+18 more)

### Community 84 - "features/settings/view-models.ts (84)"
Cohesion: 0.12
Nodes (26): CLOCK_SLICE, metadata, providerKeyName(), SettingsPage(), SettingCard(), SettingCardProps, TONE_ICON, TONE_TEXT (+18 more)

### Community 85 - "features/scenarios/components (85)"
Cohesion: 0.15
Nodes (24): pillForRunStatus(), RunProgressHeader(), deleteConsequence(), HubHeader(), HubHeaderProps, NEXT_COPY, NextStepCard(), OverviewTab() (+16 more)

### Community 86 - "features/reports/components (86)"
Cohesion: 0.13
Nodes (23): ChartSources, toChartSources(), AuditRail(), ComparisonHeader(), ComparisonHeaderProps, ReportToc(), ReportView(), ReportViewProps (+15 more)

### Community 87 - "lib/ingest/detect.ts (87)"
Cohesion: 0.13
Nodes (23): EMPTY, firstLine(), fromText(), prepareSeed(), SeedMeta, DECLARED_OK, DetectedFile, DetectedKind (+15 more)

### Community 88 - "lib/engine/schemas (88)"
Cohesion: 0.09
Nodes (27): PersonaBatchLLMSchema, SeedPostBatchLLMSchema, PanelAnswersLLMSchema, PanelMappingLLMSchema, LlmOutput, NarrativeSetLLMSchema, asNode(), CHART_CONTEXT (+19 more)

### Community 89 - "app/scenarios/[id] (89)"
Cohesion: 0.13
Nodes (22): HANDLERS, HeadProps, HubLive(), HubLiveHead(), HubLiveProps, loadHub(), generateMetadata(), one() (+14 more)

### Community 90 - "lib/utils/polling.ts (90)"
Cohesion: 0.14
Nodes (20): useIncrementalPoll(), Options, Status, usePolledResource(), advancePoll(), Envelope, ERROR_STEPS_MS, IDLE_STEPS_MS (+12 more)

### Community 91 - "features/interviews/chat-model.ts (91)"
Cohesion: 0.14
Nodes (23): bare(), chatErrorKind, lastUserText(), MessageLike, messageText(), NO_ANSWER_TEXT, pickAgents(), PickerAgent (+15 more)

### Community 92 - "lib/db/repositories (92)"
Cohesion: 0.12
Nodes (19): AgentStateRow, RoundPatch, STATE_COLUMNS, updateRound(), agentStates, assertTransition(), canTransition(), INTERVIEW_TRANSITIONS (+11 more)

### Community 93 - "lib/engine/rounds (93)"
Cohesion: 0.14
Nodes (25): eventPostSeq(), batchMembers(), loadBatch(), activationFor(), applyRoundEvents(), AUTHOR_CLASS, baseWorldVars(), defaultRunEvents() (+17 more)

### Community 94 - "lib/utils/format.ts (94)"
Cohesion: 0.14
Nodes (25): deltaFor(), clock(), compact, dayPart, formatEta(), formatPercentRange(), formatPointsDelta(), formatRelativeTime() (+17 more)

### Community 95 - "lib/db/repositories (95)"
Cohesion: 0.11
Nodes (24): checkedGroup(), createRunGroup(), findRunGroupByRequestId(), getRunGroup(), GroupEventInput, insertRunEvents(), insertRunGroup(), listRunGroups() (+16 more)

### Community 96 - "features/settings/queries.ts (96)"
Cohesion: 0.13
Nodes (25): GET, HealthQuery, ADR-0009, aiPart(), aiStatus(), CallOutcomes, ComponentStatus, dbPart() (+17 more)

### Community 97 - "lib/utils/access-token.ts (97)"
Cohesion: 0.18
Nodes (22): AccessBody, DELETE, POST, requireGate(), ACCESS_COOKIE, ACCESS_TTL_SECONDS, accessCookie(), accessKey() (+14 more)

### Community 98 - "features/reports/commands.ts (98)"
Cohesion: 0.16
Nodes (20): POST, POST, assertUsableReplica(), createReport(), FINISHED, loadGroups(), markReportFailed(), planReport() (+12 more)

### Community 99 - "app/scenarios/[id] (99)"
Cohesion: 0.16
Nodes (20): HubPanel(), HubPanelProps, interviewRows(), newestCompleted(), reportCards(), loadKnowledgeState(), log, worldVersionsOf() (+12 more)

### Community 100 - "features/interviews/panel-model.ts (100)"
Cohesion: 0.18
Nodes (23): createPanelAction(), PanelBuilder(), PanelBuilderProps, StarterSets(), usePanelEstimate(), appendQuestions(), blankQuestion(), DEFAULT_SCALE (+15 more)

### Community 101 - "lib/engine/schemas (101)"
Cohesion: 0.10
Nodes (23): PERSONA, QUARTERS, SHARE_MAX, SHARE_MIN, RunConfigSchema, LIBRARY_SEGMENT_IDS, LibrarySegmentIdEnum, LibraryShares (+15 more)

### Community 102 - "features/reports/chart-data.ts (102)"
Cohesion: 0.14
Nodes (20): ValueUnit, LiftClass, firstKey(), GgLike, LevelRow, levels(), pick(), PsmLike (+12 more)

### Community 103 - "components/shared/cost-badge.tsx (103)"
Cohesion: 0.13
Nodes (19): Breakdown(), CostBadge(), CostBadgeProps, costLevel, CostLine, CostVariant, LEVEL_FILL, LEVEL_TEXT (+11 more)

### Community 104 - "lib/engine/rounds (104)"
Cohesion: 0.12
Nodes (21): NewPostRecord, agentPostSeq(), AppliedRows, ApplyInput, ApplyTarget, applyTurn(), contentRow(), CountablePost (+13 more)

### Community 105 - "lib/ai/issues.ts (105)"
Cohesion: 0.12
Nodes (18): AiWarningCode, childSchemas(), declaredKeys(), declaredKeysOrNone(), EMPTY_REPLY_ISSUE, eventIssueLines(), eventIssuesOf(), isolatedWarnings (+10 more)

### Community 106 - "lib/engine/agents (106)"
Cohesion: 0.21
Nodes (18): ACTOR_TAG_PADDING, actorAgent(), assignSegments(), drawAffinities(), drawLambda(), drawOcean(), drawOutDegree(), drawPlatforms() (+10 more)

### Community 107 - "lib/engine/rounds (107)"
Cohesion: 0.15
Nodes (19): BatchSummary, Member, Outcome, runTurn(), stateRow(), stopAtCap(), summariesWritten(), summaryDue() (+11 more)

### Community 108 - "lib/ingest/parse (108)"
Cohesion: 0.13
Nodes (16): asList(), generate(), number(), text(), turnContext(), htmlTreeShape(), ATTRIBUTES, corrupt (+8 more)

### Community 109 - "lib/ingest/parse (109)"
Cohesion: 0.17
Nodes (11): DICT_WINDOW_BYTES, dictEndingAtEnd(), DictReader, HEADER, isDelim(), isWhite(), OTHER, PdfDict (+3 more)

### Community 110 - "components/layout/system-banners.tsx (110)"
Cohesion: 0.13
Nodes (15): metadata, RootLayout(), TexturePatterns(), RouteFocus(), SystemBanner, SystemBanners(), TONE_CLASS, TONE_ICON (+7 more)

### Community 111 - "features/interviews/components (111)"
Cohesion: 0.13
Nodes (19): PolledResource, OpenPanel(), OpenPanelProps, PanelWorkspace(), PanelWorkspaceProps, toDrafts(), EstimateState, PanelEnvelope (+11 more)

### Community 112 - "lib/engine/interview (112)"
Cohesion: 0.15
Nodes (16): computeGaborGranger(), demandOf(), elasticities(), GgRespondent, GgResult, ggValue(), monotoneRatings(), ladder (+8 more)

### Community 113 - "lib/engine/interview (113)"
Cohesion: 0.16
Nodes (18): computePsm(), crossing(), Curve, CurveKey, Answers, ascending(), buildPsmCurves(), countAtMost() (+10 more)

### Community 114 - "lib/ai/calls.ts (114)"
Cohesion: 0.20
Nodes (17): clip(), createLlmCallRecorder(), LlmCallSink, PROMPT_LOG_MAX_CHARS, toLlmCallRow(), record, CallRef, LLM_ERROR_CODES (+9 more)

### Community 115 - "lib/ai/retry.ts (115)"
Cohesion: 0.17
Nodes (17): abortableSleep(), BackoffInfo, backoffMs(), classifyApiError(), classifyError(), FINAL, MAX_BACKOFF_MS, present() (+9 more)

### Community 116 - "features/scenarios/components (116)"
Cohesion: 0.18
Nodes (14): CompareRunsDialog(), CardProps, ExampleCard, ExampleHandlers, ExampleStrip(), StripProps, exampleProgress(), ExampleStage (+6 more)

### Community 117 - "lib/ai/mock (117)"
Cohesion: 0.17
Nodes (18): Post, NarrativesMock, ReportSectionMock, byCodeUnits(), HUMAN_VALIDATION_CONDITION, mockNarratives(), mockReportSection(), mostEngaged() (+10 more)

### Community 118 - "lib/engine/social-graph (118)"
Cohesion: 0.18
Nodes (18): INFLUENCE_WEIGHT, Author, completeSeedPosts(), Draft, nonEmpty(), pickAuthor(), pickTopic(), planSeedPosts() (+10 more)

### Community 119 - "lib/engine/hash.ts (119)"
Cohesion: 0.19
Nodes (16): canonical(), canonicalJson(), canonicalNumber(), canonicalRecord(), isPlainObject(), refuse(), sha256Hex(), Point (+8 more)

### Community 120 - "lib/engine/constants.ts (120)"
Cohesion: 0.20
Nodes (17): ACTIVATION, BAND, DRIFT, ENGAGEMENT_WEIGHTS, FEED, GRAPH, MEMORY, MERGE (+9 more)

### Community 121 - "features/reports/components (121)"
Cohesion: 0.14
Nodes (15): DotMeter(), TONE, EXPORT_COLUMNS, Risk, RiskRegister(), SCALES, titleCase(), TONE (+7 more)

### Community 122 - "lib/db/repositories (122)"
Cohesion: 0.12
Nodes (14): EntityQuery, EntityRecord, FactRecord, KnowledgeGraph, NewEntityRecord, NewFactRecord, NewRelationRecord, RelationRecord (+6 more)

### Community 123 - "lib/templates/example-library.ts (123)"
Cohesion: 0.15
Nodes (15): librarySegments(), LibrarySkeptic, OverlayActor, overlayActors(), LibrarySegmentId, ActorOverlayEntry, ActorOverlayEntrySchema, LibrarySegment (+7 more)

### Community 124 - "app/reports/[id] (124)"
Cohesion: 0.19
Nodes (14): log, PageShell(), todaySpend(), compose(), daysOf(), generateMetadata(), load, Props (+6 more)

### Community 125 - "features/reports/chart-sources.ts (125)"
Cohesion: 0.16
Nodes (15): buildChartSources(), DistributionRowDto, GG_CURVES, ggTable(), GgTableDto, histRows(), LiftRowDto, panelTables() (+7 more)

### Community 126 - "components/shared/status-pill.tsx (126)"
Cohesion: 0.16
Nodes (13): PanelStatusValue, PILL_STATUSES, pillForReportStatus(), PILLS, PillSpec, PillStatus, ReportStatusValue, StatusPillProps (+5 more)

### Community 127 - "features/interviews/components (127)"
Cohesion: 0.17
Nodes (10): FieldProps, initialFields(), PriceLadderField(), PriceLadderFieldProps, ListFieldProps, QuestionCard(), QuestionCardProps, isLadder() (+2 more)

### Community 128 - "lib/engine/rounds (128)"
Cohesion: 0.25
Nodes (13): exampleEventInputs(), PackPost, eventMinute(), MAX_ROUND_HOURS, MAX_SCHEDULE_ROUNDS, presetHours(), roundForMinute(), roundWindows() (+5 more)

### Community 129 - "lib/config/runtime.ts (129)"
Cohesion: 0.26
Nodes (7): isDevelopment(), nodeEnv(), vercelEnv(), vercelProductionHost(), log, warnAboutStartupConfig(), inngestServeOptions()

### Community 130 - "lib/engine/interview (130)"
Cohesion: 0.21
Nodes (13): estimatePanelCost(), PANEL_TOKENS, questionCount(), QuestionResult, questionStats(), representatives(), stats(), agent() (+5 more)

### Community 131 - "lib/ingest/chunk.ts (131)"
Cohesion: 0.22
Nodes (10): chunkDocuments(), ChunkOptions, chunkText(), cutPoint(), DEFAULT_CHUNK_OPTIONS, isWordStart(), nextStart(), SENTENCE_ENDS (+2 more)

### Community 132 - "app/runs/[groupId] (132)"
Cohesion: 0.26
Nodes (12): loadWorldPage(), loadInterview(), loadWorkspace(), workspaceOf(), InterviewPage(), metadata, Props, overviewSegments() (+4 more)

### Community 133 - "features/access/access-model.ts (133)"
Cohesion: 0.27
Nodes (9): AccessPage(), metadata, Props, accessOutcome, Envelope, FAILED_MESSAGE, nextParam(), AccessForm() (+1 more)

### Community 134 - "features/knowledge/queries.ts (134)"
Cohesion: 0.31
Nodes (10): GET, fold(), getKnowledgeGraph(), subjectNames(), toFact(), toLink(), toNode(), GraphQuery (+2 more)

### Community 135 - "components/charts/end-labels.tsx (135)"
Cohesion: 0.23
Nodes (9): EndLabelPlacement, EndLabels(), EndLabelsProps, Placed, END_LABEL_FONT_PX, END_LABEL_GAP, EndLabelSpec, LabelSlot (+1 more)

### Community 136 - "lib/db/repositories (136)"
Cohesion: 0.23
Nodes (7): assertSeedCapacity(), insertSeed(), insertSeedDocument(), NewSeedRecord, SeedLimits, seedTextStats(), SeedKind

### Community 137 - "lib/engine/rounds (137)"
Cohesion: 0.29
Nodes (10): ActivationAgent, ActivationDecision, ActivationInput, activationProbability(), ActivationResult, capClass(), chunk(), hoursFactor() (+2 more)

### Community 138 - "lib/jobs/inngest.ts (138)"
Cohesion: 0.29
Nodes (8): { GET, POST, PUT }, maxDuration, CHECKPOINT_MAX_RUNTIME_S, CHECKPOINTING, deployment, inngest, INNGEST_APP_ID, loadClient()

### Community 139 - "lib/db/reset-target.ts (139)"
Cohesion: 0.33
Nodes (7): describeResetFailure(), isStrictlyInside(), LOCK_ERROR_CODES, ResetTarget, resolveResetTarget(), ROOT, targetFor()

### Community 140 - "app/fonts.ts (140)"
Cohesion: 0.29
Nodes (5): fontMono, fontSans, fontSerif, fontVariables, GlobalErrorProps

### Community 141 - "features/interviews/components (141)"
Cohesion: 0.29
Nodes (7): modulesToDrafts(), STARTER_SETS, StarterSetsProps, TYPE_LABEL, QuestionDraft, QuestionType, toDraft()

### Community 142 - "lib/ingest/parse (142)"
Cohesion: 0.38
Nodes (6): corrupt, flate(), layered(), parse(), spaces(), TIMING_RETRY

### Community 143 - "features/interviews/components (143)"
Cohesion: 0.40
Nodes (5): AudienceField(), AudienceFieldProps, clamp(), SegmentInfoDto, PanelSelection

### Community 144 - "components/theming-guard.test.ts (144)"
Cohesion: 0.40
Nodes (3): BANNED, LANE_B_ROUTES, ROOTS

### Community 145 - "lib/utils/csp.ts (145)"
Cohesion: 0.60
Nodes (3): buildCsp(), createNonce(), CspOptions

## Knowledge Gaps
- **1328 isolated node(s):** `RouteErrorProps`, `fontSerif`, `fontSans`, `fontMono`, `GlobalErrorProps` (+1323 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `cn` connect `app/dev/ui (1)` to `features/runs/components (12)`, `features/runs/components (16)`, `components/shared/confirm-dialog.tsx (18)`, `features/knowledge/components (23)`, `features/runs/components (26)`, `components/ui/sheet.tsx (32)`, `features/interviews/components (37)`, `features/seeds/components (38)`, `features/worlds/components (45)`, `components/charts/transforms.ts (48)`, `features/scenarios/components (49)`, `features/scenarios/components (51)`, `features/interviews/components (56)`, `app/dev/ui (58)`, `features/reports/report-model.ts (60)`, `features/interviews/components (64)`, `features/reports/comparison-model.ts (72)`, `app/dev/ui (76)`, `features/reports/components (77)`, `features/scenarios/components (79)`, `features/settings/view-models.ts (84)`, `features/scenarios/components (85)`, `features/reports/components (86)`, `app/scenarios/[id] (89)`, `features/interviews/chat-model.ts (91)`, `components/shared/cost-badge.tsx (103)`, `components/layout/system-banners.tsx (110)`, `features/reports/components (121)`, `components/shared/status-pill.tsx (126)`?**
  _High betweenness centrality (0.074) - this node is a cross-community bridge._
- **Why does `truncate()` connect `lib/engine/schemas (42)` to `lib/engine/agents (34)`, `lib/ai/prompts (7)`, `lib/engine/schemas (40)`, `lib/ai/issues.ts (105)`, `lib/engine/rounds (44)`, `lib/ai/structured.ts (46)`, `lib/engine/schemas (81)`, `lib/engine/schemas (19)`, `lib/engine/social-graph (21)`, `lib/templates/example-library.ts (123)`, `lib/engine/schemas (30)`, `lib/engine/schemas (31)`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Why does `Button()` connect `components/shared/confirm-dialog.tsx (18)` to `app/dev/ui (1)`, `features/access/access-model.ts (133)`, `features/scenarios/components (8)`, `lib/utils/api.ts (10)`, `features/runs/components (12)`, `features/interviews/components (141)`, `features/runs/components (16)`, `features/knowledge/components (23)`, `features/runs/components (26)`, `components/ui/sheet.tsx (32)`, `features/interviews/components (37)`, `features/seeds/components (38)`, `features/scenarios/components (49)`, `app/dev/ui (58)`, `features/interviews/components (64)`, `features/interviews/chat-model.ts (91)`, `app/scenarios/[id] (99)`, `features/interviews/panel-model.ts (100)`, `components/shared/cost-badge.tsx (103)`, `features/scenarios/components (116)`, `features/interviews/components (127)`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **What connects `RouteErrorProps`, `fontSerif`, `fontSans` to the rest of the system?**
  _1328 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `lib/jobs/drivers (0)` be split into smaller, more focused modules?**
  _Cohesion score 0.04090989243519661 - nodes in this community are weakly interconnected._
- **Should `app/dev/ui (1)` be split into smaller, more focused modules?**
  _Cohesion score 0.037800687285223365 - nodes in this community are weakly interconnected._
- **Should `app/dev/ui (2)` be split into smaller, more focused modules?**
  _Cohesion score 0.04634495938843765 - nodes in this community are weakly interconnected._