/**
 * Process trace for one extraction.
 *
 * Written to JSONL because the interesting failures happen across turns and attempts:
 * "the model returned 15 concepts but the map had 5" is only explainable when every
 * stage's input and output sit next to each other with timings. Each line is one event,
 * so `jq -s` or a small script can reconstruct the whole build.
 *
 * Set TRACE_DIR (or TRACE=off) to control it. Prompts are truncated to keep the file
 * readable; model replies are kept whole, because a truncated reply is exactly what
 * hidden the `c1: Big O notation` parser bug.
 */

import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

export type TraceEvent =
	| { kind: "build.start"; transcriptChars: number; words: number }
	| { kind: "stage.start"; stage: string; attempt?: number; prompt: string; promptChars: number }
	| { kind: "stage.reply"; stage: string; ms: number; reply: string; empty: boolean }
	| { kind: "stage.error"; stage: string; ms: number; error: string }
	| { kind: "tool.call"; tool: string; args: Record<string, unknown> }
	| { kind: "tool.result"; tool: string; ms: number; ok: boolean; summary: string }
	| { kind: "guard"; name: string; dropped: string[]; keptIn?: number; keptOut?: number }
	| { kind: "rubric"; problems: string[]; hard: number }
	| { kind: "build.end"; ms: number; concepts: number; propositions: number; attempts: number; map: boolean };

export type Tracer = {
	event: (event: TraceEvent) => void;
	/** Absolute path of this build's trace file, or null when tracing is off. */
	path: string | null;
};

const PROMPT_CHARS = 2000;

/** Cheap redaction: a key that slipped into a prompt must never land in a trace file. */
function redact(text: string): string {
	return text.replace(/\b(sk-[A-Za-z0-9]{8,}|[A-Za-z0-9_-]{32,})\b/g, "<redacted>");
}

export function createTracer(buildId: string, env: NodeJS.ProcessEnv = process.env): Tracer {
	const mode = (env.TRACE ?? "on").trim().toLowerCase();
	if (mode === "off" || mode === "0" || mode === "false") return { event: () => {}, path: null };
	const dir = env.TRACE_DIR?.trim() || join(process.cwd(), ".traces");
	const path = join(dir, `${buildId}.jsonl`);
	let ready: Promise<void> | null = null;

	return {
		path,
		event: (event) => {
			const line = JSON.stringify({ ts: new Date().toISOString(), buildId, ...event });
			ready ??= mkdir(dirname(path), { recursive: true }).then(() => undefined);
			// Fire and forget: tracing must never slow a build or fail it.
			void ready.then(() => appendFile(path, `${line}\n`, "utf8")).catch(() => {});
		},
	};
}

/** Copy of a prompt that is safe to persist. */
export const tracePrompt = (prompt: string) => redact(prompt).slice(0, PROMPT_CHARS);
