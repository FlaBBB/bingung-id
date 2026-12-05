/**
 * Process trace for one extraction.
 *
 * Written to JSONL because the interesting failures happen across turns and attempts:
 * "the model returned 15 concepts but the map had 5" is only explainable when every
 * stage's input and output sit next to each other with timings. Each line is one event,
 * so `jq -s` or a small script can reconstruct the whole build.
 *
 * The same events feed the caller through an optional `sink` array. The prototype's
 * trajectory panel is built from that copy: a build the learner watched is explainable
 * afterwards, and the file on disk is not the only reader. The sink is filled even when
 * the file is switched off (`TRACE=off`): turning off the file does not turn off the UI.
 *
 * Set TRACE_DIR (or TRACE=off) to control the file. Prompts are truncated to keep it
 * readable; model replies are kept (truncated far later), because a truncated reply is
 * exactly what hid the `c1: Big O notation` parser bug.
 */

import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

export type TraceEvent =
	| {
			/** One attachment read into text: what it was and what the read cost. */
			kind: "material.read";
			label: string;
			sourceKind: string;
			chars: number;
			ms: number;
			/** Pages, or slides for a deck, when the reader counted them. */
			pages?: number;
			scannedPages?: number;
			imagesRead?: number;
			imagesSkipped?: number;
			/** Pictures the file carries but this read did not open (an Office package counts them). */
			pictures?: number;
		}
	| { kind: "build.start"; transcriptChars: number; words: number; sources: number }
	/** One pass of the repair loop: what the model was told was wrong last time. */
	| { kind: "attempt.start"; attempt: number; feedback: string[] }
	| { kind: "stage.start"; stage: string; attempt?: number; prompt: string; promptChars: number }
	/** `replyChars` is the length the model sent; `reply` is the stored copy, capped at REPLY_CHARS. */
	| { kind: "stage.reply"; stage: string; ms: number; reply: string; replyChars?: number; empty: boolean }
	| { kind: "stage.error"; stage: string; ms: number; error: string }
	| { kind: "tool.call"; tool: string; args: Record<string, unknown> }
	| { kind: "tool.result"; tool: string; ms: number; ok: boolean; summary: string; detail?: string }
	/** A deterministic check removed or restored something; `dropped` names what. */
	| { kind: "guard"; name: string; dropped: string[]; keptIn?: number; keptOut?: number }
	/** What the rubric blocked this attempt on, so a retry can be read without the prompt. */
	| { kind: "rubric"; problems: string[] }
	/** The terminology stage rewrote a label; the caller applies them above a confidence floor. */
	| { kind: "rewrite"; applied: Rewrite[]; rejected: string[]; unresolved: string[] }
	| { kind: "build.end"; ms: number; concepts: number; propositions: number; attempts: number; map: boolean };

/** One applied terminology rewrite, as the trace records it. */
export type Rewrite = { key: string; from: string; to: string; reason: string };

export type Tracer = {
	event: (event: TraceEvent) => void;
	/** Absolute path of this build's trace file, or null when file tracing is off. */
	path: string | null;
};

const PROMPT_CHARS = 2000;
/**
 * Room for the largest reply a stage can send: a relation reply is capped at 5 200 tokens, about
 * 18 000 characters of JSON. At 4 000 the stored run of an SQL deck showed every relation and
 * question reply cut mid-array, which hid the very propositions a rejected attempt was judged on.
 */
const REPLY_CHARS = 20_000;
/** A guard that drops a whole draft can name every row; a report does not need all of them. */
const DROPPED_CHARS = 20;

/**
 * Cheap redaction: a key that slipped into a prompt must never land in a trace file.
 *
 * The generic run is letters and digits only: a url slug ("the-fundamentals-of-the-big-o-notation
 * -7fe14210b675") is long and looks keyish to a loose pattern, and redacting a source URL hides
 * exactly the evidence a trace exists to show.
 */
function redact(text: string): string {
	return text.replace(/\b(sk-[A-Za-z0-9_-]{8,}|[A-Za-z0-9]{40,})\b/g, "<redacted>");
}

/**
 * @param sink receives every event as it happens, file tracing or not. The prototype's
 *   trajectory reads it; nothing else in the server depends on it.
 */
export function createTracer(
	buildId: string,
	env: NodeJS.ProcessEnv = process.env,
	sink?: TraceEvent[],
): Tracer {
	const mode = (env.TRACE ?? "on").trim().toLowerCase();
	const off = mode === "off" || mode === "0" || mode === "false";
	if (off) return { event: (event) => void sink?.push(event), path: null };

	const dir = env.TRACE_DIR?.trim() || join(process.cwd(), ".traces");
	const path = join(dir, `${buildId}.jsonl`);
	let ready: Promise<void> | null = null;

	return {
		path,
		event: (event) => {
			sink?.push(event);
			const line = JSON.stringify({ ts: new Date().toISOString(), buildId, ...event });
			ready ??= mkdir(dirname(path), { recursive: true }).then(() => undefined);
			// Fire and forget: tracing must never slow a build or fail it.
			void ready.then(() => appendFile(path, `${line}\n`, "utf8")).catch(() => {});
		},
	};
}

/** Copy of a prompt that is safe to persist. */
export const tracePrompt = (prompt: string) => redact(prompt).slice(0, PROMPT_CHARS);

/**
 * Copy of a reply that is safe to persist.
 *
 * Longer than a prompt on purpose: a reply that parsed into two propositions instead of ten is
 * only explainable from the whole reply, and a build's replies are the largest thing a trace holds.
 */
export const traceReply = (reply: string) => redact(reply).slice(0, REPLY_CHARS);

/** At most DROPPED_CHARS rows, with the rest counted rather than listed. */
export function traceDropped(dropped: string[]): string[] {
	if (dropped.length <= DROPPED_CHARS) return dropped;
	return [...dropped.slice(0, DROPPED_CHARS), `…and ${dropped.length - DROPPED_CHARS} more`];
}
