import { createSignal } from "solid-js";
import { isRecord } from "@/lib/guards";

/**
 * What the harness did, step by step — the prototype's own trajectory.
 *
 * The panel is an instrument, not decoration: it exists so a build that behaved differently can be
 * explained afterwards. Two lessons from watching agents: a step log is only useful when it is
 * written while the step happens, and a run needs an identity (id + graph hash + prompt version) or
 * "the map looked different last time" is unanswerable.
 *
 * The steps are not HTTP calls. A learner does not care that `/api/build` was posted; what happened
 * is that the material was read, the model was asked for concepts, the terminology was repaired, the
 * relations were placed, the guards judged them, the questions were written. That is what is shown,
 * and each step keeps the request and the reply it exchanged with the server, because "the reply had
 * a verbatim span we could not ground" is a sentence you can only write after reading it.
 *
 * Everything here is local to the browser: localStorage, capped, never sent anywhere.
 */

export type Phase = "read" | "gate" | "build" | "items";

export type StepKind =
	/** Something the client did: attached a file, posted a request, waited. */
	| "note"
	/** One model call: what was asked, what came back. */
	| "model"
	/** A tool the harness used: web search, transcription, vision. */
	| "tool"
	/** A deterministic check that removed or restored something. */
	| "guard"
	/** A repair pass starting. */
	| "attempt"
	/** What an attempt failed on. */
	| "rubric"
	/** A label the terminology stage rewrote. */
	| "rewrite"
	| "error";

export type Step = {
	at: number;
	ms?: number;
	phase: Phase;
	kind: StepKind;
	/** Short verb phrase: "draft concepts", "search the web", "gate: mixed". */
	name: string;
	/** One line that carries the numbers: counts, sizes, model, duration. */
	detail?: string;
	/** What was sent to the server (or to the model), kept for the expanded view. */
	request?: string;
	/** What came back. */
	reply?: string;
	/** Small labelled rows: "kept", "dropped", "attempt". */
	facts?: { label: string; value: string }[];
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
	status: "running" | "ok" | "error" | "cancelled";
	sources: { kind: string; label: string; chars: number }[];
	steps: Step[];
	error?: string;
	build?: RunBuild;
};

const KEY = "bingung.prototype.trajectory.v2";
const MAX_RUNS = 25;
/**
 * What the browser history keeps of each payload. The history holds 25 runs in localStorage, so a
 * row keeps a readable head of its prompt and reply; a run opened from the server shows them whole.
 */
const KEPT_CHARS = 4_000;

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
		localStorage.setItem(KEY, JSON.stringify(next.slice(0, MAX_RUNS).map(forStorage)));
	} catch {
		// A full quota must not break a build.
	}
}

/** A run as the browser history stores it: every prompt and reply cut to KEPT_CHARS. */
export function forStorage(run: RunRecord): RunRecord {
	return { ...run, steps: run.steps.map((row) => ({ ...row, request: cap(row.request), reply: cap(row.reply) })) };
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
export function step(input: Omit<Step, "at"> & { at?: number }) {
	const run = ensureRun();
	setCurrent({ ...run, steps: [...run.steps, { ...input, at: input.at ?? Date.now() }] });
}

/**
 * The server's process trace, turned into rows.
 *
 * A stage has three events (asked, replied, failed) and a tool has two (called, returned); they are
 * paired here so the panel shows one row per stage instead of an event log nobody can read. The
 * events carry a duration but no wall clock, so the row time is the running total: the panel's
 * "+12.4s" is time since the request was posted, which is what a learner waited.
 */
export function recordTrace(events: unknown, phase: Phase, startedAt = Date.now()) {
	if (!Array.isArray(events)) return;
	const steps = traceToSteps(events, phase, startedAt);
	if (steps.length === 0) return;
	const run = ensureRun();
	setCurrent({ ...run, steps: [...run.steps, ...steps] });
}

/**
 * The pure half: events in, rows out. Exported because the mapping is the part worth testing — the
 * panel is only as good as its reading of a trace whose shape outlives this file.
 */
export function traceToSteps(events: unknown[], phase: Phase, startedAt = Date.now()): Step[] {
	const steps: Step[] = [];
	let at = startedAt;
	const open = new Map<string, Step>();
	/** Set once the map is delivered: everything the server does afterwards writes questions. */
	let afterDelivery = false;

	const push = (step: Step, advancesClock = true) => {
		steps.push(step);
		if (advancesClock && step.ms !== undefined) at += step.ms;
	};

	for (const event of events) {
		if (!isRecord(event) || typeof event.kind !== "string") continue;
		const at_ = at;
		const stageOf = text(event.stage);
		const eventPhase: Phase =
			afterDelivery || (stageOf !== undefined && stageOf.startsWith("items")) ? "items" : phase;
		switch (event.kind) {
			case "material.read": {
				// A deferred upload is read at the start of the run; this is the row that says so, with
				// the numbers the reader actually reported.
				const parts = [`${num(event.chars)} chars`];
				const pages = num(event.pages);
				if (pages > 0) parts.push(`${pages} page${pages === 1 ? "" : "s"}`);
				const scanned = num(event.scannedPages);
				if (scanned > 0) parts.push(`${scanned} read by the model`);
				const pictures = num(event.imagesRead);
				if (pictures > 0) parts.push(`${pictures} picture(s) read`);
				const skipped = num(event.imagesSkipped);
				if (skipped > 0) parts.push(`${skipped} picture(s) not read`);
				const carried = num(event.pictures);
				if (carried > 0) parts.push(`${carried} picture(s) in the file`);
				const ms = num(event.ms);
				if (ms > 0) parts.push(`${Math.round(ms / 1000)} s`);
				push({
					at: at_,
					phase,
					kind: "note",
					name: `read ${text(event.label) ?? "the material"}`,
					detail: parts.join(" · "),
					ms,
				});
				break;
			}
			case "build.start":
				push({
					at: at_,
					phase,
					kind: "note",
					name: "material accepted",
					detail: `${num(event.transcriptChars)} chars · ${num(event.words)} words · ${num(event.sources)} source(s)`,
				});
				break;
			case "attempt.start": {
				const attempt = num(event.attempt);
				const feedback = strings(event.feedback);
				push({
					at: at_,
					phase,
					kind: "attempt",
					name: `attempt ${attempt}`,
					detail: feedback.length > 0 ? `repairing: ${feedback[0]}` : "first pass",
					...(feedback.length > 0 ? { request: feedback.join("\n") } : {}),
				});
				break;
			}
			case "stage.start": {
				const stage = text(event.stage) || "stage";
				const row: Step = {
					at: at_,
					phase: eventPhase,
					kind: "model",
					name: stageName(stage),
					detail: `${num(event.promptChars)} char prompt`,
					request: text(event.prompt),
				};
				steps.push(row);
				open.set(`stage:${stage}`, row);
				break;
			}
			case "stage.reply": {
				const stage = text(event.stage) || "stage";
				const row = open.get(`stage:${stage}`);
				const reply = text(event.reply) ?? "";
				// The stored reply may be a capped copy; `replyChars` is what the model actually sent.
				const sent = num(event.replyChars) || reply.length;
				if (row) {
					row.reply = reply;
					row.ms = num(event.ms);
					row.detail = `${num(event.ms)} ms · ${sent} chars back${event.empty ? " · empty reply" : ""}`;
				}
				at += num(event.ms);
				break;
			}
			case "stage.error": {
				const stage = text(event.stage) || "stage";
				const row = open.get(`stage:${stage}`);
				if (row) {
					row.kind = "error";
					row.ms = num(event.ms);
					row.detail = `${num(event.ms)} ms · ${text(event.error)}`;
				}
				at += num(event.ms);
				break;
			}
			case "tool.call": {
				const tool = text(event.tool) || "tool";
				const args = isRecord(event.args) ? event.args : {};
				const row: Step = {
					at: at_,
					phase: eventPhase,
					kind: "tool",
					name: toolName(tool),
					detail: text(args.query) ?? text(args.url) ?? "",
					request: JSON.stringify(args, null, 2),
				};
				steps.push(row);
				open.set(`tool:${tool}`, row);
				break;
			}
			case "tool.result": {
				const tool = text(event.tool) || "tool";
				const row = open.get(`tool:${tool}`);
				if (row) {
					// A failed tool is an error row, not a tool row with a sad detail line: it is
					// counted in the panel's filter and read back as the run's failure report.
					if (event.ok === false) row.kind = "error";
					row.ms = num(event.ms);
					// The whole payload when the server sent one: a one-line summary is what a log
					// looks like, not what a reader needs to check the harness's work.
					row.reply = text(event.detail) ?? text(event.summary);
					// Keep what was asked for in the line, and add how it went: the query is the part a
					// reader needs when the answer was wrong.
					const asked = row.detail ? `${row.detail} · ` : "";
					row.detail = `${asked}${num(event.ms)} ms · ${event.ok === false ? "failed" : "ok"}`;
					at += num(event.ms);
				}
				break;
			}
			case "guard": {
				const dropped = strings(event.dropped);
				push({
					at: at_,
					phase,
					kind: "guard",
					name: guardName(text(event.name) || "guard"),
					detail:
						dropped.length === 0
							? "nothing dropped"
							: `${dropped.length} dropped${event.keptIn !== undefined ? ` · ${num(event.keptIn)} → ${num(event.keptOut)} kept` : ""}`,
					reply: dropped.join("\n"),
				});
				break;
			}
			case "rubric": {
				const problems = strings(event.problems);
				push({
					at: at_,
					phase,
					kind: "rubric",
					name: "rubric",
					detail: `${problems.length} blocking problem(s)`,
					reply: problems.join("\n"),
				});
				break;
			}
			case "rewrite": {
				const applied = Array.isArray(event.applied) ? event.applied.filter(isRecord) : [];
				const rejected = strings(event.rejected);
				push({
					at: at_,
					phase,
					kind: "rewrite",
					name: "terminology",
					detail:
						applied.length === 0
							? `kept as written${rejected.length > 0 ? ` · ${rejected.length} rejected` : ""}`
							: applied.map((entry) => `${text(entry.from)} → ${text(entry.to)}`).join(" · "),
					reply: [
						...applied.map((entry) => `✓ ${text(entry.from)} → ${text(entry.to)}${text(entry.reason) ? ` — ${text(entry.reason)}` : ""}`),
						...rejected.map((entry) => `✗ ${entry}`),
					].join("\n"),
				});
				break;
			}
			case "build.end":
				push({
					at: at_,
					phase: "build",
					kind: "note",
					name: event.map === true ? "map ready" : "no map",
					detail: `${num(event.concepts)} concepts · ${num(event.propositions)} propositions · ${num(event.attempts)} attempt(s) · ${Math.round(num(event.ms) / 1000)} s`,
					ms: num(event.ms),
					// `ms` here is the whole build, not one step: adding it again would double the clock.
				}, false);
				afterDelivery = true;
				break;
			default:
				break;
		}
	}

	return steps;
}

const cap = (value: string | undefined) =>
	value === undefined ? undefined : value.length > KEPT_CHARS ? `${value.slice(0, KEPT_CHARS)}…` : value;

const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value : undefined);
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const strings = (value: unknown): string[] =>
	Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

/** The model's stages, said the way the pipeline thinks about them. */
function stageName(stage: string): string {
	if (stage === "concepts") return "draft concepts";
	if (stage === "reconcile") return "repair terminology";
	if (stage === "reconcile finish") return "repair terminology · budget spent";
	if (stage.startsWith("reconcile ")) return `repair terminology · turn ${stage.slice("reconcile ".length)}`;
	if (stage === "relations") return "place relations";
	if (stage.startsWith("items")) return `write questions ${stage.slice("items".length).trim()}`;
	if (stage === "topics") return "read the material";
	if (stage === "bridges") return "bridge parked concepts";
	return stage.replace(/@\w+$/, "");
}

function toolName(tool: string): string {
	const name = tool.split(":")[0] ?? tool;
	if (name === "search") return "search the web";
	if (name === "fetch") return "read the page";
	if (name === "transcribe") return "transcribe audio";
	if (name === "vision") return "read a page";
	return name.replace(/_/g, " ");
}

function guardName(name: string): string {
	if (name === "grounding") return "grounding check";
	if (name === "weak-evidence") return "evidence check";
	if (name === "topics.skip") return "gate skipped";
	if (name === "topics.fallback") return "gate fallback";
	if (name === "reasoning.effort") return "effort adjusted";
	return name.replace(/[._]/g, " ");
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
export function finishRun(status: Exclude<RunRecord["status"], "running">, error?: string) {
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

/** Which stored run the panel is showing, or null for the live one. */
const [selected, setSelected] = createSignal<string | null>(null);

export function selectRun(id: string | null) {
	setSelected(id);
}

export function clearHistory() {
	setRuns([]);
	persist([]);
	setSelected(null);
}

export const trajectory = {
	/** Reads the stored runs. The panel calls this on mount: history must be there before any step. */
	loadHistory: ensureLoaded,
	runs,
	current,
	selected,
	step,
	beginRun,
	recordBuild,
	recordTrace,
	finishRun,
	selectRun,
	clearHistory,
};
