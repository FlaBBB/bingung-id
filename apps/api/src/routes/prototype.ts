import { Elysia, t } from "elysia";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { auth } from "@/lib/auth.ts";
import { diagnose } from "@/lib/diagnosis.ts";
import {
	ITEMS_DISCLAIMER,
	isIssuedItem,
	isTestAnswer,
	isTestItem,
	scoreTest,
	validateItems,
} from "@/lib/items.ts";
import { draftWithRepair } from "@/lib/draft.ts";
import { analyseMaterial } from "@/lib/gate.ts";
import { researchBudget } from "@/lib/research.ts";
import { getRun, listRuns, runDetail, runSummary, saveRun } from "@/lib/prototype-runs.ts";
import { createTracer, type TraceEvent } from "@/lib/trace.ts";
import { type GroundingMaterial, type Kit, buildKit, draftToMap, normaliseForGrounding } from "@/lib/kit.ts";
import { MIN_TRANSCRIPT } from "@/lib/limits.ts";
import { type LlmConfig, extractItems, llmDrafter } from "@/lib/llm.ts";
import { PROMPT_VERSION, TOPIC_PROMPT_VERSION } from "@/lib/prompt.ts";
import { checkQuality } from "@/lib/quality.ts";
import { chatBinding, draftingConfigFromEnv } from "@/providers/registry.ts";
import { ProviderError } from "@/providers/contract.ts";
import { clientIp, enterLlmGate, refusedReply } from "@/lib/llm-gate.ts";
import {
	findSession,
	issueSession,
	issuedMapFor,
	itemsFingerprint,
	mapFingerprint,
} from "@/lib/sessions.ts";
import {
	joinedText,
	legacySource,
	parseSources,
	sourceLimitsFromEnv,
	workingSet,
	type Source,
	type SourceProblem,
	type WorkingSet,
} from "@/lib/sources.ts";
import type { ConceptMap, DraftMap, TestItem } from "@/lib/types.ts";
import { resolveUpload } from "@/lib/uploads.ts";
import { authPlugin } from "@/routes/auth-plugin.ts";
import { localPlugin } from "@/routes/local-plugin.ts";

/**
 * Prototype API (transcript → map/kit/items → scoring), mounted by apps/api/src/index.ts.
 *
 * The LLM drafts content. It never scores anything: all scoring is the
 * deterministic `scoreTest()` / `diagnose()` below, so every number is
 * reproducible from stored answers. Same origin as the web app, so no CORS.
 */

// Policy limit (LLM cost/context), not a parser limit: a full 30-minute lecture
// transcript lands around 25-35k characters, so 60k leaves room for two of them.
const MAX_TRANSCRIPT = Number(process.env.MAX_TRANSCRIPT_CHARS ?? 60_000);
// Per model call: one concept stage or one relation stage. Measured 25-35 s per stage,
// so 90 s is a stall detector, not a schedule.
const LLM_CALL_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 90_000);
// Whole request: up to three repair attempts, two stages each. One attempt measured
// 49-66 s, so 300 s covers the worst case without letting a stuck build hang forever.
const LLM_TOTAL_TIMEOUT_MS = Number(process.env.LLM_TOTAL_TIMEOUT_MS ?? 300_000);
// `||` on purpose: an empty REPORT_PATH= in an env file must fall back, not become "".
const REPORT_PATH = process.env.REPORT_PATH || join(process.cwd(), ".reports/reports.jsonl");
/** Shown to learners: the operator detail (LLM_API_KEY unset) belongs in the server log. */
const AI_UNAVAILABLE = "The map service is not available right now. Please try again in a little while.";

/** Request bounds: 256k may be attached, 60k is what one map is actually built on. */
const SOURCE_LIMITS = sourceLimitsFromEnv();

type MaterialBody = {
	transcript?: string;
	sources?: { kind: string; label?: string; text?: string; uploadId?: string }[];
};

type Material = {
	sources: Source[];
	working: WorkingSet;
	/** How a stored upload was read, when the material came in as file ids. */
	traces: TraceEvent[];
};

/**
 * Reads the material out of either body shape.
 *
 * `sources` is the contract: a learner records the lecture, downloads the slides and pastes
 * notes into one request. A source is either text or a stored upload — `{ uploadId }` is read here,
 * at the start of the request that needs it, not when the file was dropped (see `lib/uploads.ts`).
 * `transcript` stays accepted because the older client posts a single text; it becomes one text
 * source, so the build and the reply cannot tell the two apart except by the count they report.
 */
async function materialFor(body: MaterialBody, userId: string): Promise<Material | SourceProblem> {
	if (body.sources !== undefined) {
		const resolved = await resolveUploads(body.sources, userId);
		if (!("sources" in resolved)) return resolved;
		const parsed = parseSources({ sources: resolved.sources }, SOURCE_LIMITS);
		if (!("sources" in parsed)) return parsed;
		const material = prepared(parsed.sources);
		return "working" in material ? { ...material, traces: resolved.traces } : material;
	}
	if (typeof body.transcript === "string") {
		const legacy = legacySource(body.transcript, SOURCE_LIMITS);
		if (!Array.isArray(legacy)) return legacy;
		const material = prepared(legacy);
		return "working" in material ? { ...material, traces: [] } : material;
	}
	return {
		status: 400,
		error: "The request is missing its material.",
		hint: 'Send { "sources": [{ "kind": "text", "label": "…", "text": "…" }] }.',
	};
}

/**
 * Replaces every `uploadId` with the text it holds.
 *
 * A read that fails stops the request with the reader's own sentence (a scanned page with no vision
 * provider, a password-protected PDF): a build on half its material would report a map about the part
 * that happened to load. The trace events travel back so the run shows the reading, with the page
 * sources and picture counts the reader reported.
 */
async function resolveUploads(
	raw: NonNullable<MaterialBody["sources"]>,
	userId: string,
): Promise<{ sources: { kind: string; label?: string; text?: string }[]; traces: TraceEvent[] } | SourceProblem> {
	const traces: TraceEvent[] = [];
	const sources: { kind: string; label?: string; text?: string }[] = [];
	for (const item of raw) {
		if (typeof item.uploadId !== "string" || item.uploadId === "") {
			sources.push(item);
			continue;
		}
		const resolved = await resolveUpload(item.uploadId, userId, process.env);
		if (!resolved.ok) {
			return { status: resolved.status, error: resolved.error, ...(resolved.hint ? { hint: resolved.hint } : {}) };
		}
		traces.push(...resolved.trace);
		sources.push({ kind: resolved.source.kind, label: resolved.source.label, text: resolved.source.text });
	}
	return { sources, traces };
}

/** The working set, plus the minimum a map can be drafted from. */
function prepared(sources: Source[]): Material | SourceProblem {
	const working = workingSet(sources, SOURCE_LIMITS);
	if (working.chars < MIN_TRANSCRIPT) {
		return { status: 400, error: `transcript too short — at least ${MIN_TRANSCRIPT} characters are needed` };
	}
	return { sources, working, traces: [] };
}

/** What the reply says about the material, so the UI never claims to have mapped more than it did. */
function materialReply(material: Material) {
	return {
		sources: material.sources.length,
		attachedChars: material.sources.reduce((sum, source) => sum + source.text.length, 0),
		workingChars: material.working.chars,
		truncated: material.working.truncated,
	};
}

/** Grounding material: several sources stay apart, one source is the plain transcript. */
function groundingFor(material: Material): string | GroundingMaterial {
	if (material.working.sources.length <= 1) return joinedText(material.working.sources);
	return {
		kind: "sources",
		sources: material.working.sources.map((source) => ({
			id: source.id,
			normalised: normaliseForGrounding(source.text),
		})),
	};
}

const materialBody = t.Object({
	transcript: t.Optional(t.String()),
	/** Topics the learner kept at the gate; only `/api/extract` reads it. */
	topicTitles: t.Optional(t.Array(t.String())),
	sources: t.Optional(
		t.Array(
			t.Object({
				kind: t.String(),
				label: t.Optional(t.String()),
				/** The text, when the client read the file itself or pasted it. */
				text: t.Optional(t.String()),
				/** A file stored by `POST /api/uploads`, read at the start of this request. */
				uploadId: t.Optional(t.String()),
			}),
		),
	),
});

/**
 * The id of the caller, or null when nobody is signed in. `/api/score/test` and
 * `/api/diagnose` stay open because the offline demo scores the shipped fixture while
 * signed out; a signed-in caller additionally gets its *issued* copy scored, which an
 * edited payload cannot match.
 */
async function optionalUserId(request: Request): Promise<string | null> {
	const resolved = await auth.api.getSession({ headers: request.headers });
	return resolved?.user.id ?? null;
}

function llmFailure(error: unknown): { status: number; message: string } {
	const message = error instanceof Error ? error.message : "extraction failed";
	const timeout = error instanceof Error && error.name === "TimeoutError";
	return {
		status: timeout ? 504 : 502,
		message: timeout
			? `the model did not answer within ${LLM_CALL_TIMEOUT_MS / 1000} s for one stage (or ${LLM_TOTAL_TIMEOUT_MS / 1000} s for the whole build)`
			: message,
	};
}


type MapRun = {
	draft: DraftMap | null;
	map: ConceptMap | null;
	kit: Kit | null;
	dropped: number;
	attempts: number;
	problems: string[];
	durationMs: number;
	/** Identity and process trace of this build: the trajectory panel reads both. */
	buildId: string;
	trace: TraceEvent[];
};

/**
 * Drafts the map for one request. Shared by `/api/extract` (map only) and `/api/build`
 * (map and questions), so the two can never drift in how they size, focus or ground a build.
 *
 * The trace is created here and travels back in the reply. It is not a log for the operator
 * alone: the prototype exists to be inspected, and a build the learner waited 50 s for should
 * say which stage took the time, what the model was asked, and what came back.
 */
async function runMap(args: { material: Material; cfg: LlmConfig; focus?: string[] }): Promise<MapRun> {
	const text = joinedText(args.material.working.sources);
	const focused = args.focus !== undefined && args.focus.length > 0;
	const started = Date.now();
	const buildId = `b${Date.now().toString(36)}`;
	// A deferred upload is read at the start of this request, so its events belong at the front of the
	// trace the run stores: "read 38 pages, 8 pictures" came before any model call.
	const trace: TraceEvent[] = [...args.material.traces];
	const tracer = createTracer(buildId, process.env, trace);
	tracer.event({
		kind: "build.start",
		transcriptChars: text.length,
		words: text.trim().split(/\s+/).filter(Boolean).length,
		sources: args.material.working.sources.length,
	});
	const bounds = focused ? { minConcepts: 5, maxConcepts: 12 } : undefined;
	const result = await draftWithRepair(
		text,
		llmDrafter(
			text,
			args.cfg,
			{ callTimeoutMs: LLM_CALL_TIMEOUT_MS, deadline: AbortSignal.timeout(LLM_TOTAL_TIMEOUT_MS), tracer, research: researchBudget() },
			focused ? { topics: args.focus! } : undefined,
		),
		groundingFor(args.material),
		bounds,
		tracer,
	);
	const draft = result.draft;
	const map = draft && draft.concepts.length >= 2 && draft.propositions.length >= 1 ? draftToMap(draft) : null;
	const durationMs = Date.now() - started;
	tracer.event({
		kind: "build.end",
		ms: durationMs,
		concepts: draft?.concepts.length ?? 0,
		propositions: draft?.propositions.length ?? 0,
		attempts: result.attempts,
		map: map !== null,
	});
	// The run screen reports every problem the delivered map has, SOFT included. The repair loop
	// deliberately only sends soft warnings back when there are many (a couple of them are not worth
	// another model call), but hiding them from the run hid the two that mattered most: a link used
	// four times, and a kind/link pair the spine requires. A report is not a retry decision.
	const report = draft ? checkQuality(draft, text, bounds) : null;

	return {
		draft,
		map,
		kit: map ? buildKit(map) : null,
		dropped: result.dropped.length,
		attempts: result.attempts,
		problems: report ? [...report.hard, ...report.soft] : result.problems,
		durationMs,
		buildId,
		trace,
	};
}

/**
 * The build action: the map, then its five question pairs.
 *
 * Shared by `/api/build` (the learner flow) and `/api/runs` (the workbench), so a stored run is
 * exactly the reply the build route would have sent. No session is issued here: a prototype run
 * is not a learner session, it is a document to inspect.
 */
async function buildOutputs(
	material: Material,
	cfg: LlmConfig,
	focus?: string[],
): Promise<{
	built: MapRun;
	items: Awaited<ReturnType<typeof extractItems>> | null;
	itemsProblems: string[];
	totalDurationMs: number;
}> {
	const started = Date.now();
	const built = await runMap({ material, cfg, focus });
	if (!built.map) return { built, items: null, itemsProblems: [], totalDurationMs: Date.now() - started };

	const text = joinedText(material.working.sources);
	const concepts = built.draft?.concepts.map((concept) => concept.label) ?? [];
	const items = await extractItems(text, concepts, cfg, {
		callTimeoutMs: LLM_CALL_TIMEOUT_MS,
		deadline: AbortSignal.timeout(LLM_TOTAL_TIMEOUT_MS),
		tracer: createTracer(built.buildId, process.env, built.trace),
	});
	return { built, items, itemsProblems: validateItems(items.draft), totalDurationMs: Date.now() - started };
}

/** What the material looked like for this run, stored beside the outputs. */
function storedMaterial(material: Material) {
	return {
		sources: material.sources.map((source) => ({ kind: source.kind, label: source.label, chars: source.text.length })),
		workingChars: material.working.chars,
		truncated: material.working.truncated,
		text: joinedText(material.working.sources),
	};
}

/**
 * How long /health waits for the model to answer. A healthcheck that can hang is not a
 * healthcheck, so this probe never outlives the caller's own timeout.
 */
const LLM_PROBE_TIMEOUT_MS = 2_500;

/**
 * What /health can say about the model, without a key or a network call.
 *
 * An operator's first question about a deployment is "is the LLM wired up at all?", and the
 * answer used to be invisible: without a key the build routes answered 503 and nothing else said
 * why. `configured` is the env alone; `reachable` costs one tiny call and is only asked when the
 * caller passes `?llm=probe`, because the container healthcheck runs every 10 s and must not spend
 * the key. Neither field can fail the healthcheck: a dead model is a degraded feature, not a dead
 * server, and rolling back the deploy would not revive it.
 */
async function llmStatus(probe: boolean) {
	const binding = chatBinding();
	if (binding instanceof ProviderError) {
		// The registry knows which env var was missing and why; repeat it instead of guessing.
		return {
			configured: false,
			reachable: null as boolean | null,
			provider: null as string | null,
			model: null as string | null,
			baseUrl: null as string | null,
			reason: binding.detail ?? binding.message,
			latencyMs: null as number | null,
		};
	}
	const status = {
		configured: true,
		reachable: null as boolean | null,
		provider: binding.provider,
		// The model id, never the key.
		model: binding.config.model,
		baseUrl: binding.config.baseUrl,
		reason: null as string | null,
		latencyMs: null as number | null,
	};
	if (!probe) return status;

	const started = Date.now();
	const signal = AbortSignal.timeout(LLM_PROBE_TIMEOUT_MS);
	try {
		await binding.chat.complete(
			{
				messages: [{ role: "user", content: "Reply with the single word: ok" }],
				maxTokens: 5,
				temperature: 0,
				effort: "none",
				signal,
				label: "health",
			},
			binding.config,
		);
		return { ...status, reachable: true, latencyMs: Date.now() - started };
	} catch (error) {
		const message = error instanceof Error ? error.message : "the model call failed";
		return { ...status, reachable: false, latencyMs: Date.now() - started, reason: message.slice(0, 300) };
	}
}

export const prototypeRoutes = new Elysia({ name: "prototype" })
	.use(authPlugin)
	.use(localPlugin)
	// Liveness probe for the container healthcheck; the web app reads `limits` from it.
	// It stays cheap (no model call unless `?llm=probe`) and never fails on a missing model.
	.get("/api/health", async ({ query }) => ({
		ok: true,
		llm: await llmStatus(query.llm === "probe"),
		limits: {
			maxTranscriptChars: MAX_TRANSCRIPT,
			llmCallTimeoutMs: LLM_CALL_TIMEOUT_MS,
			llmTotalTimeoutMs: LLM_TOTAL_TIMEOUT_MS,
		},
	}))

	/**
	 * POST /api/extract
	 * transcript -> draft map + kit. Audio transcription is not wired; the
	 * client sends a transcript.
	 *
	 * Signed-in only: this is the route that spends a paid model call. The offline demo
	 * on the same screen needs no account and stays usable, which is what the 401 says.
	 */
	.post(
		"/api/extract",
		async ({ body, request, set, user }) => {
			const cfg = draftingConfigFromEnv();
			if (!cfg) {
				set.status = 503;
				return { error: AI_UNAVAILABLE };
			}
			// Before the material: reading an uploaded PDF or recording is itself a paid model call.
			const gate = await enterLlmGate(user.id, clientIp(request.headers));
			if (!gate.ok) return refusedReply(set, gate);
			const material = await materialFor(body, user.id).catch((error: unknown) => {
				gate.release();
				throw error;
			});
			if (!("working" in material)) {
				gate.release();
				set.status = material.status;
				return { error: material.error, ...(material.hint ? { hint: material.hint } : {}) };
			}

			try {
				const built = await runMap({ material, cfg, focus: body.topicTitles });
				const sessionId =
					built.map && built.kit
						? await issueSession(user.id, "map", mapFingerprint(built.map), { map: built.map, kit: built.kit })
						: null;

				return {
					...built,
					model: cfg.model,
					promptVersion: PROMPT_VERSION,
					sessionId,
					material: materialReply(material),
				};
			} catch (error) {
				const failure = llmFailure(error);
				set.status = failure.status;
				return { error: failure.message };
			} finally {
				gate.release();
			}
		},
		{ auth: true, body: materialBody },
	)


	/**
	 * POST /api/topics
	 * Material -> did the learner attach one subject or several?
	 *
	 * Runs before an expensive build and never blocks one: a reply that cannot be read falls back
	 * to "one subject", so a bad gate answer costs nothing but the question. Only a provider
	 * failure (bad key, outage) is reported, because that would stop the build anyway.
	 */
	.post(
		"/api/topics",
		async ({ body, request, set, user }) => {
			const binding = chatBinding();
			if (binding instanceof ProviderError) {
				console.error(`[topics] chat is not configured: ${binding.detail ?? binding.message}`);
				set.status = 503;
				return { error: AI_UNAVAILABLE };
			}
			// Before the material: reading an uploaded PDF or recording is itself a paid model call.
			const gate = await enterLlmGate(user.id, clientIp(request.headers));
			if (!gate.ok) return refusedReply(set, gate);
			const material = await materialFor(body, user.id).catch((error: unknown) => {
				gate.release();
				throw error;
			});
			if (!("working" in material)) {
				gate.release();
				set.status = material.status;
				return { error: material.error, ...(material.hint ? { hint: material.hint } : {}) };
			}
			try {
				// The gate is a model call too, so its stage lands in the same trajectory the build
				// reports: "one subject" and "two subjects" are answers a reader must be able to check.
				const trace: TraceEvent[] = [];
				const tracer = createTracer(`g${Date.now().toString(36)}`, process.env, trace);
				const analysis = await analyseMaterial({ sources: material.working.sources, binding, tracer });
				return {
					...analysis,
					model: binding.config.model,
					provider: binding.provider,
					promptVersion: TOPIC_PROMPT_VERSION,
					material: materialReply(material),
					trace: [...material.traces, ...trace],
				};
			} catch (error) {
				const failure = llmFailure(error);
				set.status = failure.status;
				return { error: failure.message };
			} finally {
				gate.release();
			}
		},
		{ localAuth: true, body: materialBody },
	)


	/**
	 * POST /api/build
	 * Material -> the map and its five question pairs, in one request.
	 *
	 * The two halves used to be two round trips, so a learner waited twice for what is one
	 * action. `/api/extract` and `/api/items` stay: the eval scores a map alone, and
	 * regenerating only the questions must not pay for another build.
	 */
	.post(
		"/api/build",
		async ({ body, request, set, user }) => {
			const cfg = draftingConfigFromEnv();
			if (!cfg) {
				set.status = 503;
				return { error: AI_UNAVAILABLE };
			}
			// Before the material: reading an uploaded PDF or recording is itself a paid model call.
			const gate = await enterLlmGate(user.id, clientIp(request.headers));
			if (!gate.ok) return refusedReply(set, gate);
			const material = await materialFor(body, user.id).catch((error: unknown) => {
				gate.release();
				throw error;
			});
			if (!("working" in material)) {
				gate.release();
				set.status = material.status;
				return { error: material.error, ...(material.hint ? { hint: material.hint } : {}) };
			}
			try {
				const started = Date.now();
				const built = await runMap({ material, cfg, focus: body.topicTitles });
				const sessionId =
					built.map && built.kit
						? await issueSession(user.id, "map", mapFingerprint(built.map), { map: built.map, kit: built.kit })
						: null;

				// No map means nothing to ask questions about: report the build failure alone rather
				// than billing a second call for items the learner cannot use.
				if (!built.map) {
					return {
						...built,
						items: null,
						itemsProblems: [],
						disclaimer: ITEMS_DISCLAIMER,
						model: cfg.model,
						promptVersion: PROMPT_VERSION,
						sessionId,
						totalDurationMs: Date.now() - started,
						material: materialReply(material),
					};
				}

				const text = joinedText(material.working.sources);
				const concepts = built.draft?.concepts.map((concept) => concept.label) ?? [];
				// The questions belong to the same build, so their calls land in the same trace file
				// and the same trajectory: a reader should not have to guess which build an item came from.
				const items = await extractItems(text, concepts, cfg, {
					callTimeoutMs: LLM_CALL_TIMEOUT_MS,
					deadline: AbortSignal.timeout(LLM_TOTAL_TIMEOUT_MS),
					tracer: createTracer(built.buildId, process.env, built.trace),
				});
				const problems = validateItems(items.draft);
				const itemsSessionId =
					problems.length === 0 ? await issueSession(user.id, "items", itemsFingerprint(items.draft.items), items.draft.items) : null;

				return {
					...built,
					items: problems.length === 0 ? items.draft.items : null,
					itemsProblems: problems,
					itemsPromptVersion: items.promptVersion,
					disclaimer: ITEMS_DISCLAIMER,
					model: cfg.model,
					promptVersion: PROMPT_VERSION,
					sessionId,
					itemsSessionId,
					totalDurationMs: Date.now() - started,
					material: materialReply(material),
				};
			} catch (error) {
				const failure = llmFailure(error);
				set.status = failure.status;
				return { error: failure.message };
			} finally {
				gate.release();
			}
		},
		{ auth: true, body: materialBody },
	)

	/**
	 * POST /api/runs
	 * material -> a stored build: the map, its five question pairs, and the process trace.
	 *
	 * The workbench's one write. It is `/api/build` plus a row: same material parsing, same build,
	 * same question pairs, and the trace and outputs are kept so the run can be opened again.
	 *
	 * No session is required and no daily budget is charged: this route exists only on a local
	 * process (404 on a deploy), where the key and the database are the developer's own.
	 */
	.post(
		"/api/runs",
		async ({ body, request, set, user }) => {
			const cfg = draftingConfigFromEnv();
			if (!cfg) {
				set.status = 503;
				return { error: AI_UNAVAILABLE };
			}
			// Before the material: reading an uploaded PDF or recording is itself a paid model call.
			const gate = await enterLlmGate(user.id, clientIp(request.headers));
			if (!gate.ok) return refusedReply(set, gate);
			const material = await materialFor(body, user.id).catch((error: unknown) => {
				gate.release();
				throw error;
			});
			if (!("working" in material)) {
				gate.release();
				set.status = material.status;
				return { error: material.error, ...(material.hint ? { hint: material.hint } : {}) };
			}

			const stored = storedMaterial(material);
			try {
				const { built, items, itemsProblems, totalDurationMs } = await buildOutputs(material, cfg, body.topicTitles);
				const usable = items !== null && itemsProblems.length === 0 ? items.draft.items : null;
				const row = await saveRun({
					userId: user.id,
					status: "ok",
					model: cfg.model,
					promptVersion: PROMPT_VERSION,
					itemsPromptVersion: items?.promptVersion ?? null,
					attempts: built.attempts,
					durationMs: built.durationMs,
					totalDurationMs,
					material: stored,
					outputs: { draft: built.draft, map: built.map, kit: built.kit, items: usable, problems: built.problems },
					trace: built.trace,
				});
				return runDetail(row);
			} catch (error) {
				const failure = llmFailure(error);
				// A failed build is a process too: the material and the reason are worth finding later.
				await saveRun({
					userId: user.id,
					status: "error",
					model: cfg.model,
					promptVersion: PROMPT_VERSION,
					attempts: 0,
					durationMs: 0,
					totalDurationMs: 0,
					material: stored,
					outputs: null,
					trace: [],
					error: failure.message,
				});
				set.status = failure.status;
				return { error: failure.message };
			} finally {
				gate.release();
			}
		},
		{ workbench: true, body: materialBody },
	)

	/**
	 * GET /api/runs — the workbench list: newest first, no outputs and no material text.
	 * Every run on this machine, not only the caller's: the workbench is local-only, so the
	 * account a row was stored under is provenance, not an access rule.
	 */
	.get("/api/runs", async () => ({ runs: (await listRuns()).map(runSummary) }), { workbench: true })

	/** GET /api/runs/:id — one run with its outputs and trace, whoever built it. */
	.get(
		"/api/runs/:id",
		async ({ params, set }) => {
			const row = await getRun(params.id);
			if (!row) {
				set.status = 404;
				return { error: "That run does not exist." };
			}
			return runDetail(row);
		},
		{ workbench: true, params: t.Object({ id: t.String({ minLength: 1, maxLength: 80 }) }) },
	)

	/**
	 * POST /api/items
	 * transcript -> 5 pre/post item pairs, every distractor tagged with the
	 * misconception it represents. Drafting only; scoring is /api/score/test.
	 *
	 * The full set (answers included) is stored here under its fingerprint. The reply keeps
	 * the prototype's shape, which carries `correct`: the frozen prototype refuses an item
	 * without it, so the key still travels to that bundle. What the store buys is that a
	 * *signed-in* score is computed against this row, so an edited set cannot be rescored.
	 */
	.post(
		"/api/items",
		async ({ body, request, set, user }) => {
			const material = await materialFor(body, user.id);
			if (!("working" in material)) {
				set.status = material.status;
				return { error: material.error, ...(material.hint ? { hint: material.hint } : {}) };
			}
			const text = joinedText(material.working.sources);

			const cfg = draftingConfigFromEnv();
			if (!cfg) {
				set.status = 503;
				return { error: AI_UNAVAILABLE };
			}
			// Material first here: this body carries text only, never an upload to read.
			const gate = await enterLlmGate(user.id, clientIp(request.headers));
			if (!gate.ok) return refusedReply(set, gate);

			try {
				const result = await extractItems(text, body.concepts ?? [], cfg, {
					callTimeoutMs: LLM_CALL_TIMEOUT_MS,
					deadline: AbortSignal.timeout(LLM_TOTAL_TIMEOUT_MS),
				});
				const problems = validateItems(result.draft);
				const items = problems.length === 0 ? result.draft.items : null;
				const sessionId = items ? await issueSession(user.id, "items", itemsFingerprint(items), items) : null;

				return {
					items,
					problems,
					model: result.model,
					promptVersion: result.promptVersion,
					durationMs: result.durationMs,
					disclaimer: ITEMS_DISCLAIMER,
					sessionId,
					material: materialReply(material),
				};
			} catch (error) {
				const failure = llmFailure(error);
				set.status = failure.status;
				return { error: failure.message };
			} finally {
				gate.release();
			}
		},
		{
			auth: true,
			body: t.Object({
				transcript: t.Optional(t.String()),
				sources: t.Optional(
					t.Array(t.Object({ kind: t.String(), label: t.Optional(t.String()), text: t.String() })),
				),
				// Bounded: every label goes into the prompt.
				concepts: t.Optional(t.Array(t.String({ maxLength: 200 }), { maxItems: 60 })),
			}),
		},
	)

	/**
	 * POST /api/score/test
	 * Deterministic: correctness comes from the item set, never from the client.
	 *
	 * Open on purpose (the offline demo scores the shipped fixture while signed out). When
	 * the caller is signed in and the payload is exactly what this server issued, the stored
	 * copy is scored instead, and `basis` says which one decided the result.
	 */
	.post(
		"/api/score/test",
		async ({ body, request, set }) => {
			if (!body.items.every((item) => isTestItem(item) || isIssuedItem(item))) {
				set.status = 400;
				return { error: "items payload is malformed" };
			}
			if (!body.answers.every(isTestAnswer)) {
				set.status = 400;
				return { error: "answers payload is malformed" };
			}

			const userId = await optionalUserId(request);
			const issued = userId
				? await findSession<TestItem[]>(userId, "items", itemsFingerprint(body.items as TestItem[]))
				: null;

			try {
				const score = scoreTest(issued ?? (body.items as TestItem[]), body.form, body.answers);
				return {
					...score,
					disclaimer: ITEMS_DISCLAIMER,
					basis: issued ? "server_items" : "client_items",
				};
			} catch (error) {
				set.status = 400;
				return { error: error instanceof Error ? error.message : "scoring failed" };
			}
		},
		{
			body: t.Object({
				items: t.Array(t.Any()),
				form: t.Union([t.Literal("pre"), t.Literal("post")]),
				answers: t.Array(t.Any()),
			}),
		},
	)

	/**
	 * POST /api/diagnose
	 * goal map + learner map -> verdicts. Pure, no LLM, no storage.
	 *
	 * Same rule as scoring: a signed-in caller's board is compared against the map this
	 * server issued, found by node id so label edits still match. `basis` names the source.
	 */
	.post(
		"/api/diagnose",
		async ({ body, request }) => {
			const learner = body.learnerMap as ConceptMap;
			const sent = body.goalMap as ConceptMap;
			const userId = await optionalUserId(request);
			const issued = userId
				? await issuedMapFor(
						userId,
						sent.nodes.map((node) => node.id),
					)
				: null;
			const result = diagnose(issued ?? sent, learner);
			return {
				...result,
				basis: issued ? "server_map" : "client_map",
				disclaimer: "Reference map generated by AI, not verified by a lecturer.",
			};
		},
		{
			body: t.Object({
				goalMap: t.Object({ nodes: t.Array(t.Any()), edges: t.Array(t.Any()) }),
				learnerMap: t.Object({ nodes: t.Array(t.Any()), edges: t.Array(t.Any()) }),
			}),
		},
	)

	/**
	 * POST /api/report
	 * "Report a wrong map" — the honesty escape hatch required wherever a score
	 * is shown. Appends one JSON line; nothing is sent anywhere else.
	 */
	.post(
		"/api/report",
		async ({ body, set }) => {
			const id = crypto.randomUUID();
			const entry = {
				id,
				at: new Date().toISOString(),
				kind: body.kind,
				detail: body.detail ?? "",
				context: body.context ?? null,
			};
			try {
				await mkdir(dirname(REPORT_PATH), { recursive: true });
				await appendFile(REPORT_PATH, `${JSON.stringify(entry)}\n`, "utf8");
				return { id };
			} catch (error) {
				set.status = 500;
				return { error: error instanceof Error ? error.message : "report could not be stored" };
			}
		},
		{
			body: t.Object({
				kind: t.String({ maxLength: 40 }),
				detail: t.Optional(t.String({ maxLength: 2000 })),
				context: t.Optional(t.Any()),
			}),
		},
	);
