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
import { and, desc, eq } from "drizzle-orm";
import { db, type Db } from "@/lib/db/index.ts";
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
			trace: JSON.stringify(input.trace),
			error: input.error ?? null,
		})
		.returning();
	if (!row) throw new Error("the run could not be stored");
	return row;
}

/** Newest first: the workbench lists what was tried last at the top. */
export async function listRuns(userId: string, limit = 40, database: Db = db): Promise<PrototypeRunRow[]> {
	return database
		.select()
		.from(prototypeRun)
		.where(eq(prototypeRun.userId, userId))
		.orderBy(desc(prototypeRun.createdAt))
		.limit(limit);
}

export async function getRun(userId: string, id: string, database: Db = db): Promise<PrototypeRunRow | null> {
	const [row] = await database
		.select()
		.from(prototypeRun)
		.where(and(eq(prototypeRun.userId, userId), eq(prototypeRun.id, id)))
		.limit(1);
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
	trace: unknown[];
};

/** The whole document, for the run screen. */
export function runDetail(row: PrototypeRunRow): RunDetailReply {
	const summary = runSummary(row);
	const material = parse<RunMaterial>(row.material);
	return {
		...summary,
		material: material ?? { sources: [], workingChars: 0, truncated: false, text: "" },
		outputs: parse<RunOutputs>(row.outputs),
		trace: parse<unknown[]>(row.trace) ?? [],
	};
}
