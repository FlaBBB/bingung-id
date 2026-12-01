/**
 * End-to-end benchmark for the extraction pipeline.
 *
 * Runs the real API N times per transcript and prints one table per run, plus the
 * terminology outcome the user asked about by name: whether the ASR spelling ("ON",
 * "O1") was corrected to "O(N)", "O(1)".
 *
 *   bun scripts/bench-extract.ts [runs] [transcript...]
 *
 * Every run leaves a trace file in .traces/<buildId>.jsonl (see lib/trace.ts), so a
 * surprising number can be read back stage by stage instead of guessed at.
 */

import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";

const RUNS = Number(process.argv[2] ?? 3);
/**
 * Transcripts are local only: this repo ships no lecture material. Pass paths, or keep the
 * files in test-transcripts/ (gitignored) and let the default find them.
 */
const DEFAULT_TRANSCRIPTS = ["test-transcripts/05-big-o-notation.txt", "test-transcripts/full/05-big-o-notation.txt"];
const files = process.argv.slice(3).length > 0 ? process.argv.slice(3) : DEFAULT_TRANSCRIPTS;
const API = process.env.BENCH_API ?? "http://127.0.0.1:3200";
/** `/api/extract` needs a session: copy the Cookie header from a signed-in browser. */
const COOKIE = process.env.BENCH_COOKIE ?? "";
const OUT = join(process.cwd(), ".bench");

type Run = {
	file: string;
	run: number;
	ok: boolean;
	ms: number;
	attempts: number;
	concepts: number;
	propositions: number;
	dropped: number;
	components: number;
	map: boolean;
	problems: string[];
	labels: string[];
	buildId?: string;
	error?: string;
};

/** ASR spellings that must come out canonical after reconciliation. */
const ASR_FIXES: { from: RegExp; to: string }[] = [
	{ from: /^o\s*\(?\s*1\s*\)?$/i, to: "O(1)" },
	{ from: /^o\s*\(?\s*n\s*\)?$/i, to: "O(N)" },
	{ from: /^o\s*\(?\s*n\s*\^?\s*2\s*\)?$/i, to: "O(N^2)" },
	{ from: /^o\s*\(?\s*log\s*n\s*\)?$/i, to: "O(log N)" },
];

/** "05-big-o-notation.txt" appears twice (short + full); the parent marks the long one. */
const short = (file: string) => (file.includes("/full/") ? `full/${basename(file)}` : basename(file));

function connectedParts(keys: string[], props: { concept: string; to: string }[]): number {
	const adj = new Map(keys.map((k) => [k, new Set<string>()]));
	for (const p of props) {
		adj.get(p.concept)?.add(p.to);
		adj.get(p.to)?.add(p.concept);
	}
	const seen = new Set<string>();
	let parts = 0;
	for (const key of keys) {
		if (seen.has(key)) continue;
		parts += 1;
		const stack = [key];
		while (stack.length) {
			const current = stack.pop()!;
			if (seen.has(current)) continue;
			seen.add(current);
			for (const next of adj.get(current) ?? []) stack.push(next);
		}
	}
	return parts;
}

async function runOnce(file: string, run: number): Promise<Run> {
	const text = await Bun.file(file).text();
	const started = Date.now();
	try {
		const res = await fetch(`${API}/api/extract`, {
			method: "POST",
			headers: { "Content-Type": "application/json", ...(COOKIE ? { Cookie: COOKIE } : {}) },
			body: JSON.stringify({ sources: [{ kind: "text", label: basename(file), text }] }),
		});
		const json = (await res.json()) as {
			error?: string;
			attempts?: number;
			dropped?: number;
			draft?: { concepts: { key: string; label: string }[]; propositions: { concept: string; to: string }[] } | null;
			map?: unknown;
			problems?: string[];
			buildId?: string;
		};
		if (!res.ok) {
			return { file, run, ok: false, ms: Date.now() - started, attempts: 0, concepts: 0, propositions: 0, dropped: 0, components: 0, map: false, problems: [], labels: [], error: json.error ?? `HTTP ${res.status}` };
		}
		const draft = json.draft ?? { concepts: [], propositions: [] };
		const labels = draft.concepts.map((c) => c.label);
		return {
			file,
			run,
			ok: true,
			ms: Date.now() - started,
			attempts: json.attempts ?? 0,
			concepts: draft.concepts.length,
			propositions: draft.propositions.length,
			dropped: json.dropped ?? 0,
			// Propositions reference keys; the graph is measured on the same keys.
		components: connectedParts(draft.concepts.map((c) => c.key), draft.propositions),
			map: json.map !== null && json.map !== undefined,
			problems: json.problems ?? [],
			labels,
			buildId: json.buildId,
		};
	} catch (error) {
		return { file, run, ok: false, ms: Date.now() - started, attempts: 0, concepts: 0, propositions: 0, dropped: 0, components: 0, map: false, problems: [], labels: [], error: error instanceof Error ? error.message : String(error) };
	}
}

/** Which ASR spellings the model returned, and which of those the pipeline repaired. */
function terminology(labels: string[]) {
	const found = labels.filter((label) => ASR_FIXES.some((fix) => fix.from.test(label)));
	const canonical = labels.filter((label) => /^o\s*\(/i.test(label));
	return { raw: found, canonical };
}

await mkdir(OUT, { recursive: true });
const runs: Run[] = [];
for (const file of files) {
	for (let index = 1; index <= RUNS; index += 1) {
		process.stdout.write(`\r${basename(file)} run ${index}/${RUNS}…`);
		runs.push(await runOnce(file, index));
	}
}
process.stdout.write("\r");

console.log("\n## Per run\n");
console.log("| file | run | ok | ms | attempts | C | P | dropped | parts | map | buildId |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|");
for (const r of runs) {
	console.log(`| ${basename(r.file)} | ${r.run} | ${r.ok ? "yes" : "NO"} | ${r.ms} | ${r.attempts} | ${r.concepts} | ${r.propositions} | ${r.dropped} | ${r.components} | ${r.map ? "yes" : "no"} | ${r.buildId ?? "-"} |`);
}

const byFile = new Map<string, Run[]>();
for (const r of runs) byFile.set(r.file, [...(byFile.get(r.file) ?? []), r]);
console.log("\n## Summary\n");
console.log("| file | runs | map built | mean C | mean P | connected(1 part) | mean ms |");
console.log("|---|---|---|---|---|---|---|");
for (const [file, list] of byFile) {
	const ok = list.filter((r) => r.map);
	const mean = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0);
	console.log(`| ${short(file)} | ${list.length} | ${ok.length}/${list.length} | ${mean(ok.map((r) => r.concepts))} | ${mean(ok.map((r) => r.propositions))} | ${ok.filter((r) => r.components === 1).length}/${ok.length} | ${mean(list.map((r) => r.ms))} |`);
}

console.log("\n## Terminology (ASR spelling vs corrected)\n");
for (const r of runs.filter((x) => x.ok)) {
	const t = terminology(r.labels);
	console.log(`- ${basename(r.file)} #${r.run}: masih ejaan ASR ${JSON.stringify(t.raw)} | kanonis ${JSON.stringify(t.canonical)}`);
}

console.log("\n## Problems reported\n");
for (const r of runs.filter((x) => x.ok && x.problems.length > 0)) {
	console.log(`- ${basename(r.file)} #${r.run}: ${r.problems.join("; ")}`);
}
for (const r of runs.filter((x) => !x.ok)) console.log(`- ${basename(r.file)} #${r.run}: FAILED ${r.error}`);

await Bun.write(join(OUT, `bench-${Date.now()}.json`), JSON.stringify(runs, null, 2));
console.log(`\nJSON: .bench/ | traces: .traces/<buildId>.jsonl`);
