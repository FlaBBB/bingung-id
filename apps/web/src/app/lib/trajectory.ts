import { createSignal } from "solid-js";

/**
 * What the harness did, step by step — the prototype's own trajectory.
 *
 * The prototype exists to be inspected: a reader should be able to see every request it made, what
 * came back, and which build the graph on screen came from. Two lessons from watching agents: a
 * step log is only useful if it is written while the step happens (not reconstructed afterwards),
 * and a run needs an identity (id + graph hash + prompt version) or "the map looked different last
 * time" is unanswerable.
 *
 * Everything here is local to the browser: localStorage, capped, never sent anywhere.
 */

export type Step = {
	at: number;
	/** Short verb phrase: "POST /api/build", "read audio", "gate: mixed". */
	name: string;
	/** One line of detail: counts, sizes, model. */
	detail?: string;
	ms?: number;
};

export type RunBuild = {
	buildId: string;
	/** Short hash of the delivered map: the same graph twice gives the same hash. */
	graphHash: string;
	model: string;
	promptVersion: string;
	concepts: number;
	propositions: number;
	items: number;
	durationMs: number;
	totalDurationMs?: number;
	attempts?: number;
	truncated?: boolean;
	focusedOn: string[];
};

export type RunRecord = {
	id: string;
	startedAt: number;
	finishedAt?: number;
	status: "running" | "ok" | "error";
	sources: { kind: string; label: string; chars: number }[];
	steps: Step[];
	error?: string;
	build?: RunBuild;
};

const KEY = "bingung.prototype.trajectory.v1";
const MAX_RUNS = 25;

function load(): RunRecord[] {
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed) ? (parsed as RunRecord[]) : [];
	} catch {
		return [];
	}
}

const [runs, setRuns] = createSignal<RunRecord[]>([]);
const [current, setCurrent] = createSignal<RunRecord | null>(null);

let persisted = false;

/** localStorage is not available while the bundle is parsed on the server side; read it lazily. */
function ensureLoaded() {
	if (persisted) return;
	persisted = true;
	setRuns(load());
}

function persist(next: RunRecord[]) {
	try {
		localStorage.setItem(KEY, JSON.stringify(next.slice(0, MAX_RUNS)));
	} catch {
		// A full quota must not break a build.
	}
}

/** FNV-1a over the map JSON: short, stable, enough to tell two graphs apart. */
export function graphHash(value: unknown): string {
	const text = JSON.stringify(value);
	let hash = 0x811c9dc5;
	for (let index = 0; index < text.length; index += 1) {
		hash ^= text.charCodeAt(index);
		hash = Math.imul(hash, 0x01000193);
	}
	return (hash >>> 0).toString(16).padStart(8, "0");
}

export const newRunId = () =>
	typeof crypto !== "undefined" && "randomUUID" in crypto
		? crypto.randomUUID().slice(0, 8)
		: Math.random().toString(16).slice(2, 10);

function ensureRun(): RunRecord {
	ensureLoaded();
	const run = current();
	if (run) return run;
	const fresh: RunRecord = { id: newRunId(), startedAt: Date.now(), status: "running", sources: [], steps: [] };
	setCurrent(fresh);
	return fresh;
}

/** Records one step on the run in progress, starting a run if this is the first thing that happens. */
export function step(name: string, detail?: string, ms?: number) {
	const run = ensureRun();
	setCurrent({
		...run,
		steps: [...run.steps, { at: Date.now(), name, ...(detail ? { detail } : {}), ...(ms !== undefined ? { ms } : {}) }],
	});
}

/** Names the material this run works on. Called when the build starts, after ingest steps. */
export function beginRun(sources: { kind: string; label: string; text: string }[]) {
	const run = ensureRun();
	setCurrent({
		...run,
		startedAt: run.steps.length === 0 ? Date.now() : run.startedAt,
		sources: sources.map((source) => ({ kind: source.kind, label: source.label, chars: source.text.length })),
	});
}

export function recordBuild(build: RunBuild) {
	const run = ensureRun();
	setCurrent({ ...run, build });
}

/** Closes the run and files it in the history the panel lists. */
export function finishRun(status: "ok" | "error", error?: string) {
	const run = current();
	if (!run) return;
	const done: RunRecord = { ...run, status, finishedAt: Date.now(), ...(error ? { error } : {}) };
	setCurrent(null);
	setRuns((previous) => {
		const next = [done, ...previous].slice(0, MAX_RUNS);
		persist(next);
		return next;
	});
}

export function clearHistory() {
	setRuns([]);
	persist([]);
}

export const trajectory = {
	runs,
	current,
	step,
	beginRun,
	recordBuild,
	finishRun,
	clearHistory,
};
