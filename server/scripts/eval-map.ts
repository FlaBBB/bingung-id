/**
 * Map-quality loop: run extraction N times on one transcript and score the
 * result. Used to judge a prompt change instead of eyeballing one screenshot.
 *
 *   bun scripts/eval-map.ts <transcript.txt> [runs] [baseUrl]
 *
 * Metrics are deliberately deterministic and conservative:
 *  - linkInEvidence: the verb appears in the cited evidence span
 *  - evidenceBoth: evidence mentions both concepts it claims to relate
 *  - maxLinkReuse: how often the most repeated verb is used
 *  - maxInbound / hubShare: how much the map converges on one concept
 *  - meta: evidence pulled from video/intro chatter
 */

const [transcriptPath, runsArg, baseArg] = process.argv.slice(2);
if (!transcriptPath) {
	console.error("usage: bun scripts/eval-map.ts <transcript.txt> [runs] [baseUrl]");
	process.exit(2);
}

const runs = Math.max(1, Number(runsArg ?? 3));
const base = baseArg ?? "http://127.0.0.1:3101";
const transcript = await Bun.file(transcriptPath).text();

const norm = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const META = /\b(video|kali ini|channel|hai|halo|semangat|subscribe|lanjutan)\b/i;

type Draft = {
	concepts: { key: string; label: string }[];
	propositions: { concept: string; link: string; to: string; evidence?: string }[];
};

function score(draft: Draft) {
	const labelOf = new Map(draft.concepts.map((concept) => [concept.key, concept.label]));
	const counts = (values: string[]) => {
		const map = new Map<string, number>();
		for (const value of values) map.set(value, (map.get(value) ?? 0) + 1);
		return map;
	};

	let linkInEvidence = 0;
	let evidenceBoth = 0;
	let meta = 0;

	for (const proposition of draft.propositions) {
		const evidence = norm(proposition.evidence ?? "");
		if (evidence.includes(norm(proposition.link))) linkInEvidence += 1;
		const from = norm(labelOf.get(proposition.concept) ?? "");
		const to = norm(labelOf.get(proposition.to) ?? "");
		if (from && to && evidence.includes(from) && evidence.includes(to)) evidenceBoth += 1;
		if (META.test(proposition.evidence ?? "")) meta += 1;
	}

	const linkCounts = counts(draft.propositions.map((proposition) => proposition.link.toLowerCase()));
	const inbound = counts(draft.propositions.map((proposition) => proposition.to));
	const outbound = counts(draft.propositions.map((proposition) => proposition.concept));
	const maxInbound = Math.max(0, ...inbound.values());
	const hubShare = draft.propositions.length > 0 ? maxInbound / draft.propositions.length : 0;

	return {
		concepts: draft.concepts.length,
		propositions: draft.propositions.length,
		linkInEvidence,
		evidenceBoth,
		meta,
		maxLinkReuse: Math.max(0, ...linkCounts.values()),
		maxInbound: Number(maxInbound.toFixed(0)),
		maxOutbound: Math.max(0, ...outbound.values()),
		hubShare: Number(hubShare.toFixed(2)),
	};
}

for (let run = 1; run <= runs; run += 1) {
	const started = Date.now();
	const response = await fetch(`${base}/api/extract`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ transcript }),
	});
	const json = await response.json();
	if (!response.ok || !json.draft) {
		console.log(`run ${run}: HTTP ${response.status} ${json.error ?? ""}`);
		continue;
	}
	console.log(
		`run ${run}:`,
		JSON.stringify({
			...score(json.draft),
			attempts: json.attempts,
			fallback: json.fallback,
			dropped: json.dropped,
			ms: Date.now() - started,
		}),
	);
}

export {};
