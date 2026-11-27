import { cors } from "@elysiajs/cors";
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
 * bingung.id API — ElysiaJS on Bun.
 *
 * The LLM drafts content. It never scores anything: all scoring is the
 * deterministic `scoreTest()` / `diagnose()` below, so every number is
 * reproducible from stored answers.
 */

const PORT = Number(process.env.PORT ?? 3101);
// Policy limit (LLM cost/context), not a parser limit: a full 30-minute lecture
// transcript lands around 25-35k characters, so 60k leaves room for two of them.
const MAX_TRANSCRIPT = Number(process.env.MAX_TRANSCRIPT_CHARS ?? 60_000);
// 3 s is typical for a 29k-character lecture, but one queued upstream response
// has exceeded 45 s; a demo should not be killed by that outlier.
const LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 90_000);
const REPORT_PATH =
	process.env.REPORT_PATH ?? join(import.meta.dir, "../../.reports/reports.jsonl");

/**
 * CORS: local development everywhere, plus any origin listed in WEB_ORIGIN
 * (comma-separated) for a deployment. No wildcard by default — a public origin
 * would let any page spend the server's LLM quota.
 */
const configuredOrigins = (process.env.WEB_ORIGIN ?? "")
	.split(",")
	.map((origin) => origin.trim())
	.filter(Boolean);
const allowedOrigins = [
	...configuredOrigins,
	/^http:\/\/localhost:\d+$/,
	/^http:\/\/127\.0\.0\.1:\d+$/,
];

function llmFailure(error: unknown): { status: number; message: string } {
	const message = error instanceof Error ? error.message : "extraction failed";
	const timeout = error instanceof Error && error.name === "TimeoutError";
	return { status: timeout ? 504 : 502, message: timeout ? `LLM timed out after ${LLM_TIMEOUT_MS} ms` : message };
}

const app = new Elysia()
	.use(cors({ origin: allowedOrigins }))
	.get("/api/health", () => {
		const cfg = llmConfigFromEnv();
		return {
			ok: true,
			runtime: `bun ${Bun.version}`,
			llm: cfg ? { configured: true, model: cfg.model, baseUrl: cfg.baseUrl } : { configured: false },
			limits: { maxTranscriptChars: MAX_TRANSCRIPT, llmTimeoutMs: LLM_TIMEOUT_MS },
		};
	})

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
				return { error: "LLM not configured: set MISTRAL_API_KEY in server/.env" };
			}

			try {
				const started = Date.now();
				const result = await draftWithRepair(
					text,
					llmDrafter(text, cfg, AbortSignal.timeout(LLM_TIMEOUT_MS)),
				);
				const problems = result.problems;
				const usable = result.draft.concepts.length >= 2 && result.draft.propositions.length >= 1;
				const map = usable ? draftToMap(result.draft) : null;

				return {
					draft: result.draft,
					dropped: result.dropped.length,
					attempts: result.attempts,
					fallback: result.fallback,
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
				return { error: "LLM not configured: set MISTRAL_API_KEY in server/.env" };
			}

			try {
				const result = await extractItems(
					text,
					body.concepts ?? [],
					cfg,
					AbortSignal.timeout(LLM_TIMEOUT_MS),
				);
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

/**
 * Single-process deployment: serve the built frontend from the same origin when
 * SERVE_WEB=1 (`bun --cwd web run build` first). Development keeps using Vite's
 * proxy, so this stays off by default.
 */
if (process.env.SERVE_WEB === "1") {
	const distDir = join(import.meta.dir, "../../web/dist");
	app.get("/*", async ({ params, set }) => {
		const requested = (params["*"] ?? "").split("/").filter((part) => part && part !== ".." && part !== ".");
		const candidate = Bun.file(join(distDir, requested.join("/") || "index.html"));
		if (await candidate.exists()) return candidate;

		if (requested[0] === "api") {
			set.status = 404;
			return { error: "not found" };
		}

		// A missing file with an extension is a real 404; only routes fall back to the shell.
		if (/\.[a-z0-9]+$/i.test(requested.join("/"))) {
			set.status = 404;
			return { error: "not found" };
		}

		const shell = Bun.file(join(distDir, "index.html"));
		if (await shell.exists()) return shell;
		set.status = 404;
		return { error: "web build not found — run `bun --cwd web run build`" };
	});
}

app.listen(PORT);

console.log(`bingung.id api → ${app.server?.url} (bun ${Bun.version})`);

export type App = typeof app;
