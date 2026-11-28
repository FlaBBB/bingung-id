import { Elysia, t } from "elysia";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { diagnose } from "@/lib/diagnosis.ts";
import {
	ITEMS_DISCLAIMER,
	isTestAnswer,
	isTestItem,
	scoreTest,
	validateItems,
} from "@/lib/items.ts";
import { draftWithRepair } from "@/lib/draft.ts";
import { buildKit, draftToMap } from "@/lib/kit.ts";
import { transcriptProblem } from "@/lib/limits.ts";
import { extractItems, llmConfigFromEnv, llmDrafter } from "@/lib/llm.ts";
import { PROMPT_VERSION } from "@/lib/prompt.ts";
import type { ConceptMap } from "@/lib/types.ts";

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
// Shown to learners: the operator detail (LLM_API_KEY unset) belongs in the server log.
const AI_UNAVAILABLE = "AI drafting is not available on this server right now. Use the offline demo.";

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

export const prototypeRoutes = new Elysia({ name: "prototype" })
	// Liveness probe for the container healthcheck; the web app reads `limits` from it.
	.get("/api/health", () => ({
		ok: true,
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
	 */
	.post(
		"/api/extract",
		async ({ body, set }) => {
			const text = body.transcript.trim();
			const bounds = transcriptProblem(text, MAX_TRANSCRIPT);
			if (bounds) {
				set.status = 400;
				return { error: bounds };
			}

			const cfg = llmConfigFromEnv();
			if (!cfg) {
				set.status = 503;
				return { error: AI_UNAVAILABLE };
			}

			try {
				const started = Date.now();
				const result = await draftWithRepair(
					text,
					llmDrafter(text, cfg, {
						callTimeoutMs: LLM_CALL_TIMEOUT_MS,
						deadline: AbortSignal.timeout(LLM_TOTAL_TIMEOUT_MS),
					}),
				);
				const problems = result.problems;
				const draft = result.draft;
				const map = draft && draft.concepts.length >= 2 && draft.propositions.length >= 1 ? draftToMap(draft) : null;

				return {
					draft,
					dropped: result.dropped.length,
					attempts: result.attempts,
					map,
					kit: map ? buildKit(map) : null,
					problems,
					model: cfg.model,
					promptVersion: PROMPT_VERSION,
					durationMs: Date.now() - started,
				};
			} catch (error) {
				const failure = llmFailure(error);
				set.status = failure.status;
				return { error: failure.message };
			}
		},
		{ body: t.Object({ transcript: t.String() }) },
	)

	/**
	 * POST /api/items
	 * transcript -> 5 pre/post item pairs, every distractor tagged with the
	 * misconception it represents. Drafting only; scoring is /api/score/test.
	 */
	.post(
		"/api/items",
		async ({ body, set }) => {
			const text = body.transcript.trim();
			const bounds = transcriptProblem(text, MAX_TRANSCRIPT);
			if (bounds) {
				set.status = 400;
				return { error: bounds };
			}

			const cfg = llmConfigFromEnv();
			if (!cfg) {
				set.status = 503;
				return { error: AI_UNAVAILABLE };
			}

			try {
				const result = await extractItems(text, body.concepts ?? [], cfg, {
					callTimeoutMs: LLM_CALL_TIMEOUT_MS,
					deadline: AbortSignal.timeout(LLM_TOTAL_TIMEOUT_MS),
				});
				const problems = validateItems(result.draft);

				return {
					items: problems.length === 0 ? result.draft.items : null,
					problems,
					model: result.model,
					promptVersion: result.promptVersion,
					durationMs: result.durationMs,
					disclaimer: ITEMS_DISCLAIMER,
				};
			} catch (error) {
				const failure = llmFailure(error);
				set.status = failure.status;
				return { error: failure.message };
			}
		},
		{
			body: t.Object({
				transcript: t.String(),
				concepts: t.Optional(t.Array(t.String())),
			}),
		},
	)

	/**
	 * POST /api/score/test
	 * Deterministic: correctness comes from the item set, never from the client.
	 */
	.post(
		"/api/score/test",
		({ body, set }) => {
			if (!body.items.every(isTestItem)) {
				set.status = 400;
				return { error: "items payload is malformed" };
			}
			if (!body.answers.every(isTestAnswer)) {
				set.status = 400;
				return { error: "answers payload is malformed" };
			}

			try {
				const score = scoreTest(body.items, body.form, body.answers);
				return {
					...score,
					disclaimer: ITEMS_DISCLAIMER,
					basis: "ai_reference",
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
	 */
	.post(
		"/api/diagnose",
		({ body }) => {
			const goal = body.goalMap as ConceptMap;
			const learner = body.learnerMap as ConceptMap;
			const result = diagnose(goal, learner);
			return {
				...result,
				basis: "ai_reference",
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
