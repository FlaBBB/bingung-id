import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { draftWithRepair } from "../apps/api/src/lib/draft.ts";
import { llmDrafter, type LlmConfig } from "../apps/api/src/lib/llm.ts";
import { PROMPT_VERSION } from "../apps/api/src/lib/prompt.ts";
import { checkQuality, LIMITS, type QualityReport } from "../apps/api/src/lib/quality.ts";
import type { DraftMap } from "../apps/api/src/lib/types.ts";
import { draftingConfigFromEnv } from "../apps/api/src/providers/registry.ts";

/**
 * Live map-quality eval: drafts a concept map for every lecture in test-transcripts/
 * with the production pipeline (draftWithRepair + llmDrafter) and scores it with the
 * rubric of docs/research/concept-map-quality.md:
 *   §4.1 deterministic HARD/SOFT checks (apps/api/src/lib/quality.ts)
 *   §4.2 LLM judge from a different model family: blind key ideas first, then 0–3 per
 *        proposition (correctness, link precision), then 1–5 coverage/organisation/diagnostic
 *   §4.3 the "good" verdict
 *
 *   bun run eval:maps [--only 05] [--runs 2] [--concurrency 2] [--judge ag/gemini-3.8-flash-high,zai/glm-5.3]
 *
 * Needs LLM_API_KEY (+ LLM_BASE_URL / LLM_MODEL, see .env.example). Writes
 * eval-results/<timestamp>/{report.md,results.json}. Not shown to learners.
 * The judge is uncalibrated (§4.3 asks for ~20 lecturer-rated maps first): treat its
 * scores as a regression signal, not ground truth.
 */

const ROOT = join(import.meta.dir, "..");
const args = process.argv.slice(2);
const flag = (name: string) => {
	const index = args.indexOf(`--${name}`);
	return index >= 0 ? args[index + 1] : undefined;
};
const only = flag("only");
const runs = Number(flag("runs") ?? 1);
const concurrency = Number(flag("concurrency") ?? 2);
// Tried in order: when one judge has no capacity right now, the next one grades. Each row
// records which judge graded it; compare runs only across rows graded by the same judge.
// Both defaults are outside the DeepSeek family, so the generator never grades itself.
const judgeModels = (flag("judge") ?? process.env.JUDGE_MODEL ?? "ag/gemini-3.8-flash-high,zai/glm-5.3").split(",");

type PropositionGrade = { id: string; correctness: number; linkPrecision: number; reason: string };
type Judgement = {
	model: string;
	keyIdeas: { idea: string; quote?: string }[];
	propositions: PropositionGrade[];
	coverage: { score: number; missing?: string[] };
	organisation: { score: number; reason?: string };
	diagnostic: { score: number; reason?: string };
	summary: string;
};
type Scores = { J1: number; J2: number; J3: number; J4: number; J5: number; zeros: number; ones: number };

/** Per-proposition 0–3 mean → 1–5 (§4.2), rounded to 0.5. */
const scale = (values: number[]) =>
	values.length === 0 ? 1 : Math.round((1 + (4 * (values.reduce((a, b) => a + b, 0) / values.length)) / 3) * 2) / 2;

function scores(judgement: Judgement): Scores {
	const correctness = judgement.propositions.map((p) => p.correctness);
	return {
		J1: scale(correctness),
		J2: scale(judgement.propositions.map((p) => p.linkPrecision)),
		J3: judgement.coverage.score,
		J4: judgement.organisation.score,
		J5: judgement.diagnostic.score,
		zeros: correctness.filter((value) => value === 0).length,
		ones: correctness.filter((value) => value === 1).length,
	};
}

/** Deterministic shuffle (bias control: proposition order must not carry a signal). */
function shuffled<T>(items: T[], seed: number): T[] {
	const out = [...items];
	let state = seed;
	for (let i = out.length - 1; i > 0; i -= 1) {
		state = (state * 1103515245 + 12345) % 2147483648;
		const j = state % (i + 1);
		[out[i], out[j]] = [out[j]!, out[i]!];
	}
	return out;
}

function judgePrompt(transcript: string, draft: DraftMap, seed: number): string {
	const label = new Map(draft.concepts.map((concept) => [concept.key, concept.label]));
	const list = shuffled(
		draft.propositions.map((p, i) => ({ p, id: `p${i + 1}` })),
		seed,
	)
		.map(({ p, id }) => `${id}: ${label.get(p.concept)} — ${p.link} → ${label.get(p.to)}   [evidence: "${p.evidence ?? ""}"]`)
		.join("\n");
	const root = draft.root ? label.get(draft.root) : "(none declared)";
	return `You grade a concept map that a system drafted from a lecture transcript, using the concept-mapping
literature (Novak & Cañas; Kit-Build). Students will rebuild this map from its parts: they get every concept and
every link and must reconnect them, and every wrong connection is reported as a misconception. Grade strictly.
More propositions are NOT better: an optimal map is concise and answers its focus question.

Work in this order and return STRICT JSON only:
1. Before looking at the map, read the transcript and list the 5-10 key ideas of the lecture as propositions
   (in the transcript's language), each with a short supporting quote.
2. Score every proposition of the map:
   - correctness 0-3: 0 = false, contradicts the transcript/domain, or unsupported; 1 = partially incorrect or
     over-generalised (e.g. "data berurut dibutuhkan untuk O(log N)"); 2 = true but trivial, or true only under an
     unstated condition (e.g. "O(1) memiliki jumlah tahapan"); 3 = true, supported by the evidence, stated as the
     lecturer means it.
   - linkPrecision 0-3: 0 = no relation expressed, ungrammatical (e.g. "O(N²) meningkat jumlah tahapan"), or a
     vacuous link like "terkait dengan"; 1 = generic verb equally true for many other pairs in this map
     ("memiliki", "menjelaskan", "mengikuti"); 2 = right relation type but loose ("binary search menerapkan
     O(log N)"); 3 = names HOW the concepts relate ("binary search berjalan dalam waktu O(log N)",
     "O(N²) tumbuh kuadratik terhadap ukuran input n").
3. Map-level scores 1-5:
   - coverage vs your step-1 list: 1 <30% or off-topic; 2 30-49%, central mechanism missing; 3 50-69%, at most one
     central idea missing; 4 70-89%, no central idea missing, at most 1 peripheral proposition; 5 >=90% and concise.
   - organisation: 1 spoke/star around one hub or disconnected; 2 chain or shallow two-level tree, root is a leaf
     or missing; 3 recognisable hierarchy but an over-branched node or missing intermediate concept, no meaningful
     cross-link; 4 clear hierarchy, <=4 children per concept, intermediate concepts, >=1 meaningful cross-link;
     5 as 4 and reading from the root down answers the focus question.
   - diagnostic (Kit-Build usefulness): 1 most links could attach to many pairs and still be true; 2 several
     interchangeable links, few propositions match a plausible student mistake; 3 most links have one intended
     pair but 2+ are ambiguous; 4 every link has exactly one defensible pair and >=2 propositions target known
     confusions of the topic; 5 as 4 and similar links force the student to discriminate neighbouring ideas.

JSON shape:
{ "keyIdeas": [ { "idea": "...", "quote": "..." } ],
  "propositions": [ { "id": "p1", "correctness": 0-3, "linkPrecision": 0-3, "reason": "..." } ],
  "coverage": { "score": 1-5, "missing": [ "<key idea not in the map>" ] },
  "organisation": { "score": 1-5, "reason": "..." },
  "diagnostic": { "score": 1-5, "reason": "..." },
  "summary": "<two sentences>" }

TRANSCRIPT:
"""
${transcript}
"""

MAP — focus question: ${draft.focusQuestion ?? "(none declared)"} · root: ${root}
${draft.concepts.length} concepts, ${draft.propositions.length} propositions (order is random):
${list}`;
}

async function judge(cfg: LlmConfig, transcript: string, draft: DraftMap, seed: number): Promise<Judgement> {
	const errors: string[] = [];
	for (const model of judgeModels) {
		for (let attempt = 0; attempt < 3; attempt += 1) {
			const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
				method: "POST",
				headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
				body: JSON.stringify({
					model,
					messages: [{ role: "user", content: judgePrompt(transcript, draft, seed) }],
					max_tokens: 8000,
					temperature: 0,
				}),
				signal: AbortSignal.timeout(240_000),
			});
			const json = (await res.json().catch(() => null)) as {
				choices?: { message?: { content?: string } }[];
			} | null;
			if (res.status === 429 || res.status === 503) {
				errors.push(`${model} ${res.status}`);
				await Bun.sleep(5_000 * (attempt + 1));
				continue;
			}
			if (!res.ok) {
				errors.push(`${model} ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
				break;
			}
			const text = json?.choices?.[0]?.message?.content ?? "";
			try {
				const body = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
				return { ...(JSON.parse(body) as Omit<Judgement, "model">), model };
			} catch {
				errors.push(`${model}: unparseable reply`);
				break;
			}
		}
	}
	throw new Error(`no judge available: ${errors.join("; ")}`);
}

type Result = {
	name: string;
	run: number;
	chars: number;
	attempts: number;
	dropped: number;
	durationMs: number;
	quality: QualityReport;
	draft: DraftMap;
	judgement: Judgement | null;
	scores: Scores | null;
	error?: string;
	/**
	 * NO MAP: three passes produced nothing buildable (a model failure, reported to the user).
	 * ERROR: an upstream call failed, so the run says nothing about map quality.
	 */
	verdict: "GOOD" | "ACCEPTABLE" | "REJECT" | "NO MAP" | "ERROR";
	reasons: string[];
};

/** §4.3: GOOD / ACCEPTABLE (needs lecturer edit) / REJECT. */
function verdict(quality: QualityReport, s: Scores | null) {
	const reasons: string[] = [];
	reasons.push(...quality.hard.map((h) => `HARD ${h}`));
	if (quality.soft.length > LIMITS.maxSoftWarnings) reasons.push(`${quality.soft.length} SOFT warnings`);
	if (!s) {
		const known = reasons.length > 0 ? ("REJECT" as const) : ("ERROR" as const);
		return { verdict: known, reasons: [...reasons, "no judgement"] };
	}
	const judged: string[] = [];
	if (s.J1 < 4.5) judged.push(`J1 ${s.J1}`);
	if (s.zeros > 0) judged.push(`${s.zeros} false proposition(s)`);
	if (s.ones > 1) judged.push(`${s.ones} partly wrong propositions`);
	if (s.J2 < 4) judged.push(`J2 ${s.J2}`);
	for (const [name, value] of [["J3", s.J3], ["J4", s.J4], ["J5", s.J5]] as const) {
		if (value < 4) judged.push(`${name} ${value}`);
	}
	const all = [...reasons, ...judged];
	if (all.length === 0) return { verdict: "GOOD" as const, reasons: all };
	const acceptable =
		quality.hard.length === 0 && [s.J1, s.J2, s.J3, s.J4, s.J5].every((value) => value >= 3);
	return { verdict: acceptable ? ("ACCEPTABLE" as const) : ("REJECT" as const), reasons: all };
}

async function evaluate(cfg: LlmConfig, file: string, run: number): Promise<Result> {
	const name = basename(file, ".txt") + (file.includes("/full/") ? " (full)" : "");
	const transcript = (await readFile(file, "utf8")).trim();
	const started = Date.now();
	const empty: DraftMap = { concepts: [], propositions: [] };
	try {
		const result = await draftWithRepair(
			transcript,
			llmDrafter(transcript, cfg, { callTimeoutMs: 300_000, deadline: AbortSignal.timeout(900_000) }),
		);
		const durationMs = Date.now() - started;
		const draft = result.draft;
		if (!draft) {
			return {
				name,
				run,
				chars: transcript.length,
				attempts: result.attempts,
				dropped: result.dropped.length,
				durationMs,
				quality: checkQuality(empty, null),
				draft: empty,
				judgement: null,
				scores: null,
				verdict: "NO MAP",
				reasons: ["no buildable draft in three passes", ...result.problems],
			};
		}
		const quality = checkQuality(draft, transcript);
		let judgement: Judgement | null = null;
		let error: string | undefined;
		try {
			judgement = await judge(cfg, transcript, draft, run * 7919 + name.length);
		} catch (judgeError) {
			error = judgeError instanceof Error ? judgeError.message : String(judgeError);
		}
		const s = judgement ? scores(judgement) : null;
		return {
			name,
			run,
			chars: transcript.length,
			attempts: result.attempts,
			dropped: result.dropped.length,
			durationMs,
			quality,
			draft,
			judgement,
			scores: s,
			error,
			...verdict(quality, s),
		};
	} catch (draftError) {
		const message = draftError instanceof Error ? draftError.message : String(draftError);
		return {
			name,
			run,
			chars: transcript.length,
			attempts: 0,
			dropped: 0,
			durationMs: Date.now() - started,
			quality: checkQuality(empty, null),
			draft: empty,
			judgement: null,
			scores: null,
			error: `drafting failed: ${message}`,
			verdict: "ERROR",
			reasons: ["drafting failed"],
		};
	}
}

function report(results: Result[], cfg: LlmConfig): string {
	const icon = {
		GOOD: "✅ GOOD",
		ACCEPTABLE: "🟡 ACCEPTABLE",
		REJECT: "❌ REJECT",
		"NO MAP": "🚫 NO MAP",
		ERROR: "⚠️ ERROR",
	};
	const rows = results.map((r) => {
		const s = r.scores;
		const judged = s ? `${s.J1} / ${s.J2} / ${s.J3} / ${s.J4} / ${s.J5}` : `– (${r.error ?? "?"})`;
		const st = r.quality.stats;
		return `| ${r.name}${runs > 1 ? ` #${r.run}` : ""} | ${r.attempts} | ${st.concepts}/${st.propositions} | ${st.levels} | ${st.maxIn} | ${st.crossLinks} | ${st.tierB} | ${r.quality.hard.length}/${r.quality.soft.length} | ${judged} | ${Math.round(r.durationMs / 1000)} s | ${icon[r.verdict]} |`;
	});
	const maps = results.map((r) => {
		const label = new Map(r.draft.concepts.map((concept) => [concept.key, concept.label]));
		const grade = new Map(r.judgement?.propositions.map((g) => [g.id, g]) ?? []);
		const props = r.draft.propositions
			.map((p, i) => {
				const g = grade.get(`p${i + 1}`);
				const marks = g ? ` _(c${g.correctness}/l${g.linkPrecision}${g.correctness < 3 || g.linkPrecision < 3 ? `: ${g.reason}` : ""})_` : "";
				return `${i + 1}. ${label.get(p.concept)} **— ${p.link} →** ${label.get(p.to)}${marks}`;
			})
			.join("\n");
		const missing = r.judgement?.coverage.missing?.map((m) => `- ${m}`).join("\n") || "- none";
		const checks = [...r.quality.hard.map((h) => `- HARD: ${h}`), ...r.quality.soft.map((s) => `- SOFT: ${s}`)].join("\n") || "- all pass";
		const judgeLine = r.judgement ? `${r.judgement.summary} _(judge: ${r.judgement.model})_` : r.error;
		const head = r.draft.focusQuestion || r.draft.root
			? `Focus question: ${r.draft.focusQuestion ?? "–"} · root: ${r.draft.root ? label.get(r.draft.root) : "–"}\n\n`
			: "";
		return `### ${r.name}${runs > 1 ? ` #${r.run}` : ""} — ${icon[r.verdict]}\n\n${head}${props}\n\n**Checks**\n${checks}\n\n**Judge:** ${judgeLine}\n\n**Missing key ideas**\n${missing}\n`;
	});
	const count = (v: Result["verdict"]) => results.filter((r) => r.verdict === v).length;
	return `# Map-quality eval — ${new Date().toISOString()}

Generator \`${cfg.model}\` via ${cfg.baseUrl} · prompt \`${PROMPT_VERSION}\` · judges \`${judgeModels.join(", ")}\`
Rubric: docs/research/concept-map-quality.md (§4.1 checks, §4.2 judge, §4.3 verdict). The judge is not calibrated yet.

**GOOD ${count("GOOD")} · ACCEPTABLE ${count("ACCEPTABLE")} · REJECT ${count("REJECT")} · NO MAP ${count("NO MAP")} · ERROR ${count("ERROR")}** (of ${results.length}; NO MAP = three passes produced nothing buildable, ERROR = upstream failure — neither is a quality verdict)

| Transcript | Attempts | C/P | Levels | Max in | Cross-links | Generic links | Hard/Soft | J1 / J2 / J3 / J4 / J5 | Time | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
${rows.join("\n")}

## Maps

${maps.join("\n")}`;
}

/** Runs `tasks` with at most `limit` in flight, keeping result order. */
async function pool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
	const results: T[] = new Array(tasks.length);
	let next = 0;
	const worker = async () => {
		while (next < tasks.length) {
			const index = next++;
			results[index] = await tasks[index]!();
			console.log(`  done ${index + 1}/${tasks.length}`);
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
	return results;
}

const cfg = draftingConfigFromEnv();
if (!cfg) {
	console.error("LLM_API_KEY is not set (see .env.example).");
	process.exit(1);
}

const dir = join(ROOT, "test-transcripts");
const files = [
	...(await readdir(dir)).filter((f) => f.endsWith(".txt")).map((f) => join(dir, f)),
	...(await readdir(join(dir, "full"))).filter((f) => f.endsWith(".txt")).map((f) => join(dir, "full", f)),
].filter((file) => !only || basename(file).includes(only));

const tasks = files.flatMap((file) => Array.from({ length: runs }, (_, run) => () => evaluate(cfg, file, run + 1)));
const results = await pool(tasks, concurrency);

const out = join(ROOT, "eval-results", `${PROMPT_VERSION}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
await mkdir(out, { recursive: true });
await writeFile(
	join(out, "results.json"),
	JSON.stringify({ model: cfg.model, judgeModels, promptVersion: PROMPT_VERSION, results }, null, 2),
);
await writeFile(join(out, "report.md"), report(results, cfg));
const tally = ["GOOD", "ACCEPTABLE", "REJECT", "NO MAP", "ERROR"].map((v) => `${v} ${results.filter((r) => r.verdict === v).length}`);
console.log(`${tally.join(" · ")} → ${join(out, "report.md")}`);
