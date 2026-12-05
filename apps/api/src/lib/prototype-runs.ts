/**
 * Stored prototype runs: the durable half of the workbench.
 *
 * A prototype build is a document — material in, a map and its question pairs out, plus the process
 * that produced them. The browser used to be the only copy (`localStorage`), which meant a run could
 * not be opened from another machine, compared across days, or looked at again once the tab closed;
 * and the one question a bad map raises — "what did the harness actually do?" — had no answer once
 * the page was gone. This module owns the write and the two reads, and the JSON boundaries.
 */

import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { db, type Db } from "@/lib/db/index.ts";
import { isRecord } from "@/lib/guards.ts";
import { prototypeRun, type PrototypeRunRow } from "@/lib/db/schema.ts";
import type { Kit } from "@/lib/kit.ts";
import type { ConceptMap, DraftMap, TestItem } from "@/lib/types.ts";

export type RunSource = { kind: string; label: string; chars: number };

export type RunMaterial = {
	sources: RunSource[];
	/** Characters the map was actually built from (after the working cut). */
	workingChars: number;
	truncated: boolean;
	/** The joined working text, kept so a loaded run can be read without the original upload. */
	text: string;
};

export type RunOutputs = {
	draft: DraftMap | null;
	map: ConceptMap | null;
	kit: Kit | null;
	items: TestItem[] | null;
	problems: string[];
};

/**
 * One thing the build tried and could not do.
 *
 * A page that would not open, a provider that refused a call: the run still finishes, and without
 * this list the only evidence is a row inside a trace nobody opens. The workbench counts these on
 * the list and names them on the run.
 */
export type RunFailure = {
	kind: "tool" | "model";
	/** `fetch:web.mit.edu`, `search:keenable`, or the drafting stage that failed. */
	name: string;
	/** The URL or query that failed, when the tool had one. */
	target?: string;
	reason: string;
};

/**
 * Reads the failures out of a process trace.
 *
 * The trace records a failed tool as `tool.result` with `ok: false` and the reason in `summary`;
 * the target lives in the `tool.call` that preceded it. A model stage that threw is a
 * `stage.error`. Both are results of the build, not exceptions — which is exactly why they used to
 * disappear.
 */
export function failuresFromTrace(trace: unknown[]): RunFailure[] {
	const failures: RunFailure[] = [];
	const calls = new Map<string, Record<string, unknown>>();
	for (const event of trace) {
		if (!isRecord(event) || typeof event.kind !== "string") continue;
		if (event.kind === "tool.call" && typeof event.tool === "string") {
			calls.set(event.tool, isRecord(event.args) ? event.args : {});
			continue;
		}
		if (event.kind === "tool.result" && typeof event.tool === "string" && event.ok === false) {
			const args = calls.get(event.tool) ?? {};
			const target =
				typeof args.url === "string" ? args.url : typeof args.query === "string" ? args.query : undefined;
			failures.push({
				kind: "tool",
				name: event.tool,
				...(target ? { target } : {}),
				reason: typeof event.summary === "string" ? event.summary : "failed",
			});
			continue;
		}
		if (event.kind === "stage.error") {
			failures.push({
				kind: "model",
				name: typeof event.stage === "string" ? event.stage : "model",
				reason: typeof event.error === "string" ? event.error : "failed",
			});
		}
	}
	return failures;
}

export type SaveRunInput = {
	userId: string;
	status: "ok" | "error";
	model: string;
	promptVersion: string;
	itemsPromptVersion?: string | null;
	attempts: number;
	durationMs: number;
	totalDurationMs: number;
	material: RunMaterial;
	outputs: RunOutputs | null;
	trace: unknown[];
	error?: string | null;
};

const parse = <T>(value: string | null): T | null => {
	if (value === null || value === "") return null;
	try {
		return JSON.parse(value) as T;
	} catch {
		return null;
	}
};

const countConcepts = (map: ConceptMap | null) => map?.nodes.filter((node) => node.type === "concept").length ?? 0;
const countPropositions = (map: ConceptMap | null) => map?.nodes.filter((node) => node.type === "link").length ?? 0;

export async function saveRun(input: SaveRunInput, database: Db = db): Promise<PrototypeRunRow> {
	const failures = failuresFromTrace(input.trace);
	const [row] = await database
		.insert(prototypeRun)
		.values({
			id: randomUUID(),
			userId: input.userId,
			createdAt: new Date(),
			status: input.status,
			model: input.model,
			promptVersion: input.promptVersion,
			itemsPromptVersion: input.itemsPromptVersion ?? null,
			attempts: input.attempts,
			durationMs: input.durationMs,
			totalDurationMs: input.totalDurationMs,
			material: JSON.stringify(input.material),
			conceptCount: countConcepts(input.outputs?.map ?? null),
			propositionCount: countPropositions(input.outputs?.map ?? null),
			itemCount: input.outputs?.items?.length ?? 0,
			outputs: input.outputs ? JSON.stringify(input.outputs) : null,
			failureCount: failures.length,
			failures: JSON.stringify(failures),
			trace: JSON.stringify(input.trace),
			error: input.error ?? null,
		})
		.returning();
	if (!row) throw new Error("the run could not be stored");
	return row;
}

/**
 * Newest first, across every account.
 *
 * The workbench is local-only (see `lib/prototype-mode.ts`), so scoping this list to a session would
 * hide exactly what it is for: on the machine where builds happen, the question is "what did the last
 * runs do", not "which account made this row". The `user_id` column stays — the foreign key keeps a
 * run attributable, and a signed-in local build is still stored against its account.
 */
export async function listRuns(limit = 40, database: Db = db): Promise<PrototypeRunRow[]> {
	return database.select().from(prototypeRun).orderBy(desc(prototypeRun.createdAt)).limit(limit);
}

/** One run by id, with no owner filter, for the same reason the list has none. */
export async function getRun(id: string, database: Db = db): Promise<PrototypeRunRow | null> {
	const [row] = await database.select().from(prototypeRun).where(eq(prototypeRun.id, id)).limit(1);
	return row ?? null;
}

export type RunSummaryReply = {
	id: string;
	createdAt: string;
	status: string;
	model: string;
	promptVersion: string;
	itemsPromptVersion: string | null;
	attempts: number;
	durationMs: number;
	totalDurationMs: number;
	concepts: number;
	propositions: number;
	items: number;
	/** Tool calls and model stages that failed; the trace has the detail. */
	failures: number;
	/** Labels only: the list screen never needs the text, and a 60k-char string per row is waste. */
	material: { sources: RunSource[]; workingChars: number; truncated: boolean };
	error: string | null;
};

export function runSummary(row: PrototypeRunRow): RunSummaryReply {
	const material = parse<RunMaterial>(row.material);
	return {
		id: row.id,
		createdAt: row.createdAt.toISOString(),
		status: row.status,
		model: row.model,
		promptVersion: row.promptVersion,
		itemsPromptVersion: row.itemsPromptVersion,
		attempts: row.attempts,
		durationMs: row.durationMs,
		totalDurationMs: row.totalDurationMs,
		concepts: row.conceptCount,
		propositions: row.propositionCount,
		items: row.itemCount,
		failures: row.failureCount,
		material: {
			sources: material?.sources ?? [],
			workingChars: material?.workingChars ?? 0,
			truncated: material?.truncated ?? false,
		},
		error: row.error,
	};
}

export type RunDetailReply = RunSummaryReply & {
	material: RunMaterial;
	outputs: RunOutputs | null;
	/** The full report. Rows stored before the report existed are read back from their trace. */
	failureDetail: RunFailure[];
	trace: unknown[];
};

/** The whole document, for the run screen. */
export function runDetail(row: PrototypeRunRow): RunDetailReply {
	const summary = runSummary(row);
	const material = parse<RunMaterial>(row.material);
	const trace = parse<unknown[]>(row.trace) ?? [];
	// A row written before the failure report existed has an empty column but a trace that knows.
	const stored = parse<RunFailure[]>(row.failures);
	return {
		...summary,
		material: material ?? { sources: [], workingChars: 0, truncated: false, text: "" },
		outputs: parse<RunOutputs>(row.outputs),
		failureDetail: stored ?? failuresFromTrace(trace),
		trace,
	};
}
