import type { DraftMap } from "@/lib/types.ts";

/**
 * Deterministic quality checks for a drafted concept map: the HARD/SOFT rubric of
 * docs/research/concept-map-quality.md §4.1 (check ids A1–E1 refer to that section).
 *
 * Used twice: by the repair loop (HARD failures and too many SOFT warnings go back to
 * the model as feedback) and by the live eval (scripts/eval-maps.ts).
 *
 * Every message contains "concept" or "proposition" so `classifyProblems` routes it
 * to the right drafting stage, and names the offending label so the fix is exact.
 */

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
const squash = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** Notation such as O(N²) counts as one word. */
const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Tier A: says nothing about how two concepts relate (B1, HARD on any use). */
const TIER_A: Record<string, true> = {
	terkait: true,
	"terkait dengan": true,
	berkaitan: true,
	"berkaitan dengan": true,
	berhubungan: true,
	"berhubungan dengan": true,
	menyangkut: true,
	mengenai: true,
	tentang: true,
	dan: true,
	dengan: true,
	melibatkan: true,
	"berasosiasi dengan": true,
	"ada hubungannya dengan": true,
	"related to": true,
	"is related to": true,
	"relates to": true,
	"associated with": true,
	"connected to": true,
	"linked to": true,
	involves: true,
	about: true,
	and: true,
	with: true,
};

/** Tier B: legitimate for class membership, uninformative as a default (B2, by share). */
const TIER_B: Record<string, true> = {
	memiliki: true,
	mempunyai: true,
	punya: true,
	ada: true,
	terdapat: true,
	adalah: true,
	merupakan: true,
	ialah: true,
	yaitu: true,
	termasuk: true,
	mencakup: true,
	meliputi: true,
	menggunakan: true,
	memakai: true,
	menjelaskan: true,
	menunjukkan: true,
	menghasilkan: true,
	memengaruhi: true,
	mempengaruhi: true,
	mengikuti: true,
	menerapkan: true,
	has: true,
	have: true,
	is: true,
	are: true,
	"is a": true,
	includes: true,
	contains: true,
	uses: true,
	explains: true,
	shows: true,
	produces: true,
	affects: true,
	follows: true,
	applies: true,
};

/** Tier C: intransitive, so "X meningkat Y" is not a sentence (B3, HARD when bare). */
const TIER_C: Record<string, true> = {
	meningkat: true,
	menurun: true,
	bertambah: true,
	berkurang: true,
	tumbuh: true,
	berubah: true,
	naik: true,
	turun: true,
	berjalan: true,
	increases: true,
	grows: true,
	decreases: true,
	runs: true,
};

/**
 * B6: the label is a literal translation of the English verb, or a vague catch-all, instead
 * of what the lecturer would say (notes: catatan-perbaikan-concept-map.md §3). The value is
 * the label that says the same thing; it is quoted back to the model so the fix is exact.
 */
const LITERAL: Record<string, string> = {
	mengilustrasikan: "adalah contoh",
	menggambarkan: "adalah contoh",
	mendemonstrasikan: "adalah contoh",
	menggantikan: "dapat diganti dengan",
};

/** B7: a link that names no relation at all, only that two things co-vary or co-occur. */
const VAGUE: Record<string, true> = {
	"bertambah seiring": true,
	"seiring dengan": true,
};

/** "O(1) tidak bertambah seiring jumlah data" is a real claim about invariance, so negation is exempt. */
const NEGATED = /(?:^|\s)(?:tidak|bukan|tak)\s/;

const has = (table: Record<string, true>, link: string) => Object.hasOwn(table, norm(link));

/**
 * B8: labels that state the same relation in different words. "Stack adalah jenis dari struktur
 * data" and "queue adalah bagian dari struktur data" name one relation twice; a learner rebuilding
 * the map cannot tell whether the two links mean the same thing or not.
 */
const SYNONYM_GROUPS: string[][] = [
	["jenis dari", "bagian dari", "termasuk kategori", "merupakan jenis"],
	["adalah contoh", "contohnya", "dicontohkan oleh", "adalah ilustrasi"],
	["membutuhkan", "memerlukan", "mensyaratkan"],
	["berjalan dalam", "memiliki kompleksitas", "kompleksitasnya"],
];
/** Word-boundary containment, so "mengilustrasikan hubungan" is caught too. */
const banned = (link: string) => ` ${norm(link)} `;

export type QualityReport = {
	hard: string[];
	soft: string[];
	stats: {
		concepts: number;
		propositions: number;
		tierB: number;
		maxIn: number;
		maxOut: number;
		hub: string | null;
		components: number;
		/** Undirected BFS levels from the root (root = level 1). */
		levels: number;
		/** Cyclomatic number P − C + components: propositions beyond a spanning forest. */
		crossLinks: number;
		root: string | null;
	};
};

export const LIMITS = {
	maxDegree: 4,
	maxHubRatio: 0.35,
	minLevels: 3,
	minConcepts: 6,
	maxConcepts: 25,
	softMinConcepts: 8,
	softMaxConcepts: 20,
	maxTierBShare: 0.4,
	softTierBShare: 0.25,
	maxSoftWarnings: 2,
	/** A link is a verb phrase, not a second proposition: "menghindari perhitungan ulang" is too long. */
	maxLinkWords: 3,
};

/**
 * Runs the deterministic rubric. `transcript` enables the grounding check E1;
 * pass null when it is not available.
 */
export type SizeBounds = { minConcepts: number; maxConcepts: number };

export function checkQuality(
	draft: DraftMap,
	transcript: string | null,
	bounds?: SizeBounds,
): QualityReport {
	const hard: string[] = [];
	const soft: string[] = [];
	const C = draft.concepts.length;
	const P = draft.propositions.length;
	const label = new Map(draft.concepts.map((concept) => [concept.key, concept.label]));
	const nameOf = (key: string) => label.get(key) ?? key;

	// A. Labels
	for (const concept of draft.concepts) {
		const words = wordCount(concept.label);
		if (words >= 5 || concept.label.length > 30) hard.push(`concept label too long: "${concept.label}" (max 3 words)`);
		else if (words === 4) soft.push(`concept label is 4 words: "${concept.label}" (aim for 1-3)`);
	}
	const conceptLabels = draft.concepts.map((concept) => squash(concept.label)).filter((text) => text.length >= 3);
	draft.propositions.forEach((proposition, index) => {
		const link = proposition.link;
		const at = `proposition ${index + 1}`;
		const words = wordCount(link);
		if (words > LIMITS.maxLinkWords) {
			hard.push(`${at}: the link "${link}" is ${words} words; keep it to ${LIMITS.maxLinkWords}`);
		}
		const padded = banned(link);
		const literal = Object.entries(LITERAL).find(([phrase]) => padded.includes(` ${phrase} `));
		if (literal) hard.push(`${at}: "${link}" is a literal translation; use "${literal[1]}"`);
		const vague = NEGATED.test(norm(link)) ? undefined : Object.keys(VAGUE).find((phrase) => padded.includes(` ${phrase} `));
		if (vague) hard.push(`${at}: "${link}" names no relation; state the verb that does`);
		const squashed = squash(link);
		const inside = conceptLabels.find((text) => squashed.includes(text));
		if (inside) hard.push(`${at}: the link "${link}" repeats a node label; the link must only name the relation`);
	});

	// B. Linking-phrase specificity
	const tierA = draft.propositions.filter((p) => has(TIER_A, p.link)).map((p) => p.link);
	if (tierA.length > 0) {
		hard.push(`proposition link(s) say nothing about how the two ends relate: ${[...new Set(tierA)].join(", ")}`);
	}
	const tierC = draft.propositions.filter((p) => has(TIER_C, p.link));
	for (const p of tierC) {
		hard.push(
			`proposition "${nameOf(p.concept)} ${p.link} ${nameOf(p.to)}" is not a sentence: "${p.link}" needs a complement such as "terhadap", "secara", "sebanding"`,
		);
	}
	const tierB = draft.propositions.filter((p) => has(TIER_B, p.link));
	const tierBShare = P > 0 ? tierB.length / P : 0;
	const tierBList = [...new Set(tierB.map((p) => norm(p.link)))].join(", ");
	if (tierBShare > LIMITS.maxTierBShare) {
		hard.push(`proposition links too generic: ${tierB.length}/${P} use ${tierBList}; say how the two ends relate instead`);
	} else if (tierBShare > LIMITS.softTierBShare) {
		soft.push(`proposition links somewhat generic: ${tierB.length}/${P} use ${tierBList}`);
	}
	const linkUses = new Map<string, number>();
	for (const p of draft.propositions) linkUses.set(norm(p.link), (linkUses.get(norm(p.link)) ?? 0) + 1);
	for (const [link, uses] of linkUses) {
		if (uses > 2) soft.push(`proposition link "${link}" is used ${uses} times (max 2): identical links are interchangeable in the kit`);
	}

	// C. Structure
	const inDegree = new Map<string, number>();
	const outDegree = new Map<string, number>();
	const neighbours = new Map<string, Set<string>>(draft.concepts.map((c) => [c.key, new Set<string>()]));
	const pairs = new Set<string>();
	for (const p of draft.propositions) {
		inDegree.set(p.to, (inDegree.get(p.to) ?? 0) + 1);
		outDegree.set(p.concept, (outDegree.get(p.concept) ?? 0) + 1);
		neighbours.get(p.concept)?.add(p.to);
		neighbours.get(p.to)?.add(p.concept);
		const pair = [p.concept, p.to].sort().join("|");
		if (pairs.has(pair)) {
			hard.push(`two propositions join the same pair "${nameOf(p.concept)}" / "${nameOf(p.to)}"; keep the one the lecturer states`);
		}
		pairs.add(pair);
	}
	const top = (degrees: Map<string, number>) =>
		[...degrees.entries()].reduce<[string | null, number]>((best, entry) => (entry[1] > best[1] ? entry : best), [null, 0]);
	const [hubKey, maxIn] = top(inDegree);
	const [fanKey, maxOut] = top(outDegree);
	if (maxIn > LIMITS.maxDegree) {
		hard.push(`proposition hub: ${maxIn} propositions point into "${nameOf(hubKey!)}" (max ${LIMITS.maxDegree}); attach some of them to a more specific intermediate concept`);
	} else if (P > 0 && maxIn / P > LIMITS.maxHubRatio && P >= 6) {
		hard.push(`proposition hub: "${nameOf(hubKey!)}" receives ${maxIn} of ${P} propositions; spread the relations out`);
	}
	if (maxOut > LIMITS.maxDegree) {
		hard.push(`proposition fan-out: "${nameOf(fanKey!)}" starts ${maxOut} propositions (max ${LIMITS.maxDegree}); group them under an intermediate concept`);
	}

	const component = new Map<string, number>();
	let components = 0;
	for (const key of neighbours.keys()) {
		if (component.has(key)) continue;
		components += 1;
		const stack = [key];
		component.set(key, components);
		while (stack.length > 0) {
			for (const next of neighbours.get(stack.pop()!) ?? []) {
				if (component.has(next)) continue;
				component.set(next, components);
				stack.push(next);
			}
		}
	}
	if (components > 1) {
		hard.push(`proposition graph is split into ${components} disconnected parts; connect them with relations the lecturer states`);
	}

	const declaredRoot = draft.root && label.has(draft.root) ? draft.root : null;
	if (!declaredRoot) hard.push("concept root missing: name the most general concept of the lecture as root");
	const degree = (key: string) => (neighbours.get(key)?.size ?? 0);
	const root =
		declaredRoot ??
		[...neighbours.keys()].filter((key) => key !== hubKey).sort((a, b) => degree(b) - degree(a))[0] ??
		null;
	if (declaredRoot && degree(declaredRoot) < 2) {
		hard.push(`concept root "${nameOf(declaredRoot)}" is a leaf; the root should open at least 2 propositions`);
	}

	let levels = 0;
	if (root) {
		const depth = new Map([[root, 1]]);
		const queue = [root];
		while (queue.length > 0) {
			const current = queue.shift()!;
			for (const next of neighbours.get(current) ?? []) {
				if (depth.has(next)) continue;
				depth.set(next, depth.get(current)! + 1);
				queue.push(next);
			}
		}
		levels = Math.max(...depth.values());
	}
	if (C >= 8 && levels < LIMITS.minLevels) {
		hard.push(`proposition hierarchy is flat (${levels} levels from the root, need ${LIMITS.minLevels}): add intermediate concepts between the root and the details`);
	}
	const crossLinks = P - C + components;
	if (C >= 8 && crossLinks < 1) {
		hard.push("proposition cross-link missing: add one relation the lecturer states between two different branches");
	}
	if (C > 0 && (P < C - 1 || P > 2.2 * C)) {
		soft.push(`proposition density ${P}/${C} outside ${C - 1}–${Math.floor(2.2 * C)}`);
	}

	// B8: one relation, one label. The children of one concept must not describe the same
	// relation with two members of one group.
	const linksByParent = new Map<string, Set<string>>();
	for (const proposition of draft.propositions) {
		// Grouped by the parent end: "stack --jenis dari--> struktur data" and
		// "queue --bagian dari--> struktur data" are two labels for one parent's relation.
		const links = linksByParent.get(proposition.to) ?? new Set<string>();
		links.add(norm(proposition.link));
		linksByParent.set(proposition.to, links);
	}
	for (const group of SYNONYM_GROUPS) {
		for (const [parent, links] of linksByParent) {
			const used = group.filter((link) => links.has(link));
			if (used.length < 2) continue;
			hard.push(
				`proposition children of "${nameOf(parent)}" use ${used.map((link) => `"${link}"`).join(" and ")} for the same relation; pick one label and use it for every kind of the category`,
			);
		}
	}

	// D. Size
	// A focused build maps one topic, so it is judged against that smaller size: the default
	// floor would reject a map that is correctly narrow.
	const minConcepts = bounds?.minConcepts ?? LIMITS.minConcepts;
	const maxConcepts = bounds?.maxConcepts ?? LIMITS.maxConcepts;
	if (C < minConcepts || C > maxConcepts) {
		hard.push(`concept count ${C} outside ${minConcepts}–${maxConcepts}`);
	} else if (C < LIMITS.softMinConcepts || C > LIMITS.softMaxConcepts) {
		soft.push(`concept count ${C} outside ${LIMITS.softMinConcepts}–${LIMITS.softMaxConcepts}`);
	}

	// E. Grounding (evidence is already enforced by pruneUngrounded). Every word of a label
	// must occur in the transcript; the label as a whole need not, so "array terurut" is
	// grounded by "array sudah terurut". Symbols and words under 3 letters are not checked,
	// so "O(N²)" is not rejected when the lecturer says "N kuadrat".
	if (transcript) {
		const source = squash(transcript);
		const missing = draft.concepts.filter((concept) =>
			concept.label
				.toLowerCase()
				.split(/[^\p{L}\p{N}]+/u)
				.some((word) => /^\p{L}{3,}$/u.test(word) && !source.includes(word)),
		);
		if (missing.length > 0) {
			hard.push(`concept label(s) not found in the transcript: ${missing.map((m) => `"${m.label}"`).join(", ")}; use the lecturer's own words`);
		}
	}

	return {
		hard,
		soft,
		stats: {
			concepts: C,
			propositions: P,
			tierB: tierB.length,
			maxIn,
			maxOut,
			hub: hubKey ? nameOf(hubKey) : null,
			components,
			levels,
			crossLinks,
			root: root ? nameOf(root) : null,
		},
	};
}

/** Problems the repair loop should send back: every HARD failure, plus SOFT ones when there are too many. */
export function qualityProblems(draft: DraftMap, transcript: string | null, bounds?: SizeBounds): string[] {
	const report = checkQuality(draft, transcript, bounds);
	return report.soft.length > LIMITS.maxSoftWarnings ? [...report.hard, ...report.soft] : report.hard;
}
