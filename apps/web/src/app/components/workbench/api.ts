import { apiUrl } from "@/lib/api-base";
import { isRecord } from "@/lib/guards";
import type { ConceptMap, DraftMap, Kit, TestItem } from "@/lib/types";

/**
 * The workbench's server API: a run is a stored build.
 *
 * A run has an identity, the material it was built from, the outputs (map, kit, question pairs) and
 * the process trace. The list only carries what a card shows; opening one fetches the rest, because
 * the trace and the material text are tens of kilobytes nobody needs to list.
 */

export type RunSource = { kind: string; label: string; chars: number };

export type RunSummary = {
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
	/** Tool calls and model stages that failed; the run screen lists them. */
	failures: number;
	material: { sources: RunSource[]; workingChars: number; truncated: boolean };
	error: string | null;
};

export type RunFailure = {
	kind: "tool" | "model";
	name: string;
	target?: string;
	reason: string;
};

export type RunOutputs = {
	draft: DraftMap | null;
	map: ConceptMap | null;
	kit: Kit | null;
	items: TestItem[] | null;
	problems: string[];
};

export type RunDetail = RunSummary & {
	material: RunSummary["material"] & { text: string };
	outputs: RunOutputs | null;
	failureDetail: RunFailure[];
	trace: unknown[];
};

/** A reply the workbench cannot use, carrying the sentence to show. */
export class RunsError extends Error {
	override readonly name = "RunsError";
	readonly status: number;

	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

async function readError(res: Response): Promise<RunsError> {
	const body: unknown = await res.json().catch(() => null);
	if (isRecord(body) && typeof body.error === "string") return new RunsError(body.error, res.status);
	return new RunsError(`request failed (${res.status})`, res.status);
}

export async function listRuns(): Promise<RunSummary[]> {
	const res = await fetch(apiUrl("/runs"), { headers: { Accept: "application/json" } });
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	if (!isRecord(body) || !Array.isArray(body.runs)) throw new RunsError("the run list was malformed", res.status);
	return body.runs as RunSummary[];
}

export async function getRun(id: string): Promise<RunDetail> {
	const res = await fetch(apiUrl(`/runs/${encodeURIComponent(id)}`), { headers: { Accept: "application/json" } });
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	if (!isRecord(body) || typeof body.id !== "string") throw new RunsError("the run reply was malformed", res.status);
	return body as RunDetail;
}

/** Creates a run. The reply is the whole run, so the caller can show it without a second request. */
export async function createRun(input: {
	sources: { kind: string; label: string; text?: string; uploadId?: string }[];
	topicTitles?: string[];
}): Promise<RunDetail> {
	const res = await fetch(apiUrl("/runs"), {
		method: "POST",
		headers: { "Content-Type": "application/json", Accept: "application/json" },
		body: JSON.stringify({
			sources: input.sources,
			...(input.topicTitles && input.topicTitles.length > 0 ? { topicTitles: input.topicTitles } : {}),
		}),
	});
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	if (!isRecord(body) || typeof body.id !== "string") throw new RunsError("the build reply was malformed", res.status);
	return body as RunDetail;
}
