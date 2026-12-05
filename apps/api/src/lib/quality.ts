import { sizeTargets } from "@/lib/prompt.ts";
import { isQuoted } from "@/lib/reconcile.ts";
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

/**
 * B6: the label is a literal translation of the English verb, so it names a relation nobody
 * would say out loud in Indonesian (notes: catatan-perbaikan-concept-map.md §3). The value is
 * the label that says the same thing, quoted back to the model so the fix is exact.
 */
const LITERAL: Record<string, string> = {
	mengilustrasikan: "adalah contoh",
	menggambarkan: "adalah contoh",
	mendemonstrasikan: "adalah contoh",
	menggantikan: "dapat diganti dengan",
};

/** B7: the label only says two things move together, which is not a relation between them. */
const VAGUE: Record<string, true> = {
	"bertambah seiring": true,
	"seiring dengan": true,
};

/**
 * A full sentence, not a linking phrase: it starts with a subject pronoun, or joins two clauses
 * with a conjunction, or carries a finite subject-verb pair. "menjaga" and "menambah satu tahapan"
 * both pass; "big O menunjukkan bahwa jumlah tahapan tetap" does not.
 */
const SENTENCE = /^\s*(?:ini|itu|yang|dia|ia|mereka|kita|kalian|saya)\b|\b(?:sehingga|karena|sedangkan|apabila|meskipun|bahwa)\b/;

/**
 * A clause hidden in the link: the link still carries its own object ("menampilkan hanya baris yang
 * cocok di kedua tabel") instead of naming the relation. The relative or subordinate marker is what
 * gives it away — a linking phrase is the verb, and everything after it belongs to the target concept.
 */
const CLAUSE = /\b(?:yang|ketika|jika|apabila|sehingga|karena|selama|saat|agar|supaya)\b/i;

/** Labels that state the same relation in different words (B8): pick one, use it everywhere. */
const SYNONYM_GROUPS: string[][] = [
	["jenis dari", "bagian dari", "termasuk kategori", "merupakan jenis"],
	["adalah contoh", "contohnya", "dicontohkan oleh", "adalah ilustrasi"],
	["membutuhkan", "memerlukan", "mensyaratkan"],
	["berjalan dalam", "memiliki kompleksitas", "kompleksitasnya"],
];

/** "O(1) tidak bertambah seiring jumlah data" is a real claim about invariance, so negation is exempt. */
const NEGATED = /(?:^|\s)(?:tidak|bukan|tak)\s/;

/** A link that names membership: the one relation a family of kinds is joined by. */
const KIND_LINK = /(?:jenis|bagian|termasuk|merupakan|macam|kategori)/i;

/**
 * A link that is a definition, not a relation.
 *
 * Either it carries a clause of its own ("baris yang cocok", "ketika ada kecocokan"), or it has grown
 * past any verb phrase a lecturer would say: Cañas' own map tops out at five words, and seven is where
 * the phrase stops being a relation and starts being the claim.
 */
export const linkCarriesClause = (link: string): boolean => {
	const words = wordCount(link);
	return words >= 7 || (words >= 4 && CLAUSE.test(link));
};

/** True for the membership phrase that joins a kind to its category. */
export const isKindLink = (link: string): boolean => KIND_LINK.test(link);

/** "ada empat", "jenisnya", "terdiri dari", "contohnya": the lecture is naming a family. */
const ENUMERATION = /(?:ada\s+(?:dua|tiga|empat|lima|enam)|jenisnya|macamnya|terdiri\s+dari|kategorinya)/i;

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

const has = (table: Record<string, unknown>, link: string) => Object.hasOwn(table, norm(link));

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
	/**
	 * Out-edges are allowed one more than in-edges: a category that enumerates four kinds and also
	 * states what it measures legitimately opens five or six, and the user's reference Big O map does
	 * exactly that (mengukur + four "jenis dari"). Measured: the spine fix tripped the old limit of 4
	 * on a map a lecturer would call correct.
	 */
	maxOutDegree: 6,
	maxHubRatio: 0.35,
	minLevels: 3,
	minConcepts: 6,
	maxConcepts: 25,
	/** Below this the map is a tree by definition, so a cross-link would be an invented edge. */
	crossLinkMinConcepts: 9,
	softMinConcepts: 8,
	softMaxConcepts: 20,
	maxTierBShare: 0.4,
	softTierBShare: 0.25,
	maxSoftWarnings: 2,
};

/**
 * Runs the deterministic rubric. `transcript` enables the grounding check E1;
 * pass null when it is not available.
 */
export type SizeBounds = { minConcepts: number; maxConcepts: number };

/**
 * @param bounds concept count limits. Defaults to `sizeTargets(transcript)`, which is what the prompt
 *   was told: a rubric that asks for a different number than the prompt is a build that can never pass.
 *   A focused build passes the smaller range the learner's topic justifies.
 */
export function checkQuality(draft: DraftMap, transcript: string | null, bounds?: SizeBounds): QualityReport {
	const size = transcript ? sizeTargets(transcript) : null;
	const minConcepts = bounds?.minConcepts ?? size?.minConcepts ?? LIMITS.minConcepts;
	const maxConcepts = bounds?.maxConcepts ?? size?.maxConcepts ?? LIMITS.maxConcepts;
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
	for (const proposition of draft.propositions) {
		const link = proposition.link;
		// A link names the relation, never the claim: the verb stays, its object becomes a concept.
		// "menampilkan hanya baris yang cocok di kedua tabel" is a definition wearing a link's clothes.
		if (SENTENCE.test(link)) {
			hard.push(`proposition link "${link}" is a full sentence; keep it a phrase and move the claim into concepts`);
		} else if (linkCarriesClause(link)) {
			hard.push(
				wordCount(link) >= 7 && !CLAUSE.test(link)
					? `proposition link "${link}" is ${wordCount(link)} words long; a linking phrase is the verb, not the claim — keep the relation and make its object a concept`
					: `proposition link "${link}" carries a clause; keep the relation in the link and make its object a concept (e.g. "baris yang cocok")`,
			);
		}
		const squashed = squash(link);
		const inside = conceptLabels.find((text) => squashed.includes(text));
		if (inside) hard.push(`proposition link "${link}" repeats a node label; the link must only name the relation`);
	}

	// B. Linking-phrase specificity
	const tierA = draft.propositions.filter((p) => has(TIER_A, p.link)).map((p) => p.link);
	if (tierA.length > 0) {
		hard.push(`proposition link(s) say nothing about how the two ends relate: ${[...new Set(tierA)].join(", ")}`);
	}
	const tierC = draft.propositions.filter((p) => has(TIER_C, p.link));
	for (const p of tierC) {
		hard.push(
			`proposition "${nameOf(p.concept)} ${p.link} ${nameOf(p.to)}" is not a sentence: "${p.link}" needs a complement such as "terhadap", "secara", "seiring"`,
		);
	}
	const literal = draft.propositions.filter((p) => has(LITERAL, p.link));
	for (const p of literal) {
		hard.push(
			`proposition "${nameOf(p.concept)} ${p.link} ${nameOf(p.to)}" translates the English verb; write "${LITERAL[norm(p.link)]}" instead`,
		);
	}
	const vague = draft.propositions.filter((p) => has(VAGUE, p.link) && !NEGATED.test(norm(p.link)));
	for (const p of vague) {
		hard.push(
			`proposition "${nameOf(p.concept)} ${p.link} ${nameOf(p.to)}" names no relation; say what actually changes, e.g. "menambah" or "tumbuh sebanding dengan"`,
		);
	}
	// One relation, one label. Different kinds of a category may relate differently
	// ("O(1) tidak bergantung pada n" vs "O(n) tumbuh linear terhadap n"), but two labels that are
	// synonyms for the SAME relation are not. In the reported Big O map two kinds were "jenis dari"
	// and two "bagian dari" the same parent, so the kit showed two relations where the lecture has one.
	//
	// Judged per parent, because that is where the confusion appears: children of one concept must
	// not split a relation between synonyms.
	const childrenOf = new Map<string, Set<string>>();
	for (const p of draft.propositions) {
		childrenOf.set(p.to, new Set([...(childrenOf.get(p.to) ?? []), norm(p.link)]));
	}
	for (const group of SYNONYM_GROUPS) {
		for (const [parent, links] of childrenOf) {
			const used = group.filter((label) => links.has(label));
			if (used.length < 2) continue;
			hard.push(
				`proposition children of "${nameOf(parent)}" use ${used.map((l) => `"${l}"`).join(" and ")} for the same relation; pick one label and use it for every kind of the category`,
			);
		}
	}
	const tierB = draft.propositions.filter((p) => has(TIER_B, p.link));
	const tierBShare = P > 0 ? tierB.length / P : 0;
	const tierBList = [...new Set(tierB.map((p) => norm(p.link)))].join(", ");
	if (tierBShare > LIMITS.maxTierBShare) {
		hard.push(`proposition links too generic: ${tierB.length}/${P} use ${tierBList}; say how the two ends relate instead`);
	} else if (tierBShare > LIMITS.softTierBShare) {
		soft.push(`proposition links somewhat generic: ${tierB.length}/${P} use ${tierBList}`);
	}
	// No "used N times" limit: a category that enumerates its kinds repeats one label on purpose
	// (the spine), and that is the relation the kit should teach. A generic link used for unrelated
	// relations is caught by the Tier B share above and by the prompt's own vocabulary list.

	// C. Structure
	const inDegree = new Map<string, number>();
	const outDegree = new Map<string, number>();
	const neighbours = new Map<string, Set<string>>(draft.concepts.map((c) => [c.key, new Set<string>()]));
	const directed = new Map<string, string>();
	for (const p of draft.propositions) {
		inDegree.set(p.to, (inDegree.get(p.to) ?? 0) + 1);
		outDegree.set(p.concept, (outDegree.get(p.concept) ?? 0) + 1);
		neighbours.get(p.concept)?.add(p.to);
		neighbours.get(p.to)?.add(p.concept);
		const forward = `${p.concept}|${p.to}`;
		const backward = `${p.to}|${p.concept}`;
		// A kind/definition pair is connected once. When the existing edge is the membership one
		// ("JOIN --memiliki jenis--> INNER JOIN"), a proposition running back is almost always the
		// definition forced onto the category ("INNER JOIN --menampilkan ...--> JOIN"), which reads as
		// one long sentence. Two ordinary relations may legitimately face each other ("GROUP BY
		// --memfilter grup menggunakan--> HAVING" and "HAVING --diproses setelah--> GROUP BY"), so the
		// check is tied to the membership link, not to the pair alone.
		const membership = directed.get(backward);
		if (membership !== undefined && isKindLink(membership)) {
			hard.push(
				`proposition "${nameOf(p.concept)} ${p.link} ${nameOf(p.to)}" runs back along the pair "${nameOf(p.to)}" / "${nameOf(p.concept)}", whose other edge is the membership link "${membership}"; a definition is not a relation back to its category — attach the claim to the concept it is about, or park it`,
			);
		} else if (directed.has(forward)) {
			hard.push(`two propositions join the same pair "${nameOf(p.concept)}" / "${nameOf(p.to)}"; keep the one the lecturer states`);
		}
		directed.set(forward, p.link);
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
	if (maxOut > LIMITS.maxOutDegree) {
		hard.push(`proposition fan-out: "${nameOf(fanKey!)}" starts ${maxOut} propositions (max ${LIMITS.maxOutDegree}); group them under an intermediate concept`);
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
	// A connected map already holds the minimum C-1 edges, all of them tree edges. In Kit-Build
	// the cross-link has one specific job: keep O(log N) from being a child of a single node when
	// the lecturer compares the complexity classes. Forcing an extra edge on a lecture this short
	// only makes the map denser than the transcript justifies, so it starts one concept higher.
	if (C >= LIMITS.crossLinkMinConcepts && P <= C - 1) {
		hard.push("proposition cross-link missing: add one relation the lecturer states between two different branches");
	}
	if (C > 0 && (P < C - 1 || P > 2.2 * C)) {
		soft.push(`proposition density ${P}/${C} outside ${C - 1}–${Math.floor(2.2 * C)}`);
	}

	// D. Size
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
			isQuoted(concept.provenance) &&
			concept.label
				.toLowerCase()
				.split(/[^\p{L}\p{N}]+/u)
				.some((word) => /^\p{L}{3,}$/u.test(word) && !source.includes(word)),
		);
		if (missing.length > 0) {
			hard.push(`concept label(s) not found in the transcript: ${missing.map((m) => `"${m.label}"`).join(", ")}; use the lecturer's own words`);
		}
	}

	// E2. Evidence that exists but supports nothing. `pruneUngrounded` proves the cited span is in the
	// material; a real lecture can say both words in unrelated sentences ("semangat belajarnya" under a
	// claim about inheritance). This used to be a silent prune, which cut a supported-looking edge out
	// of a connected map and left the rubric rejecting the map for being disconnected. Reported instead:
	// the repair loop can quote the sentence that does state it, and a map is never damaged by the check.
	const normaliseText = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
	/** The words a sentence would have to say for it to be about this label at all. */
	const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3);
	draft.propositions.forEach((proposition, index) => {
		const evidence = normaliseText(proposition.evidence ?? "");
		if (evidence === "") return;
		const from = nameOf(proposition.concept);
		const to = nameOf(proposition.to);
		// A notation is spelled out in the lecture ("O N kuadrat") and written differently in the
		// label ("O(N^2)"), so a literal check cannot judge whether the sentence names it. Judging
		// anyway flagged every membership proposition of the Big O map on every attempt.
		const notation = (label: string) => /[^\p{L}\s]/u.test(label);
		if (notation(from) || notation(to)) return;
		const fromSquashed = normaliseText(from);
		const toSquashed = normaliseText(to);
		// Whole label first, then its words: a lecture says "Big O", the concept is "Big O notation",
		// and demanding the full phrase flagged evidence that named the concept perfectly well.
		const names = (label: string, squashed: string) =>
			(squashed !== "" && evidence.includes(squashed)) || wordsOf(label).some((word) => evidence.includes(normaliseText(word)));
		if (names(from, fromSquashed) || names(to, toSquashed)) return;
		hard.push(
			`proposition ${index + 1} ("${nameOf(proposition.concept)} ${proposition.link} ${nameOf(proposition.to)}") cites a sentence that names neither concept; quote the sentence that states it`,
		);
	});

	// C7. The lecture enumerated a family, and the map left it unparented.
	//
	// "Ada empat yang paling sering: O(1), O(N), O(N^2), O(log N)" is the spine of that map: each kind
	// hangs from the category. Measured on the 4 820-word Big O lecture, every attempt instead joined
	// each kind to its effect ("O(1) membuat jumlah tahapan") and none to "Big O notation" — a map
	// that is connected and still cannot show that the four are kinds of one idea. Only judged when
	// the material says so: the transcript carries an enumeration cue, and a family is at least three
	// labels sharing a two-character prefix (O(1), O(N), O(N^2), O(log N) share "O(").
	if (transcript && ENUMERATION.test(transcript)) {
		const families = new Map<string, { key: string; label: string }[]>();
		for (const concept of draft.concepts) {
			const prefix = concept.label.trim().slice(0, 2).toLowerCase();
			if (prefix.length < 2 || !/[\p{L}\p{N}]/u.test(prefix)) continue;
			families.set(prefix, [...(families.get(prefix) ?? []), concept]);
		}
		for (const family of families.values()) {
			if (family.length < 3) continue;
			const keys = new Set(family.map((concept) => concept.key));
			// A spine is one category joined to at least two of them by a kind link, in either
			// direction: "O(1) --jenis dari--> Big O notation" and "Big O notation --jenis dari-->
			// O(1)" say the same thing, and the user's own good map writes the first.
			const anchors = new Map<string, number>();
			for (const proposition of draft.propositions) {
				if (!KIND_LINK.test(proposition.link)) continue;
				const anchor = keys.has(proposition.concept) && !keys.has(proposition.to)
					? proposition.to
					: keys.has(proposition.to) && !keys.has(proposition.concept)
						? proposition.concept
						: null;
				if (anchor !== null) anchors.set(anchor, (anchors.get(anchor) ?? 0) + 1);
			}
			if ([...anchors.values()].some((count) => count >= 2)) continue;
			hard.push(
				`the lecture enumerates kinds of one idea (${family.map((concept) => `"${concept.label}"`).join(", ")}), but no category is joined to them by a kind link; add the "jenis dari" propositions the lecture states (one shared link for all of them)`,
			);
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
			crossLinks: Math.max(0, P - C + components),
			root: root ? nameOf(root) : null,
		},
	};
}

/** Problems the repair loop should send back: every HARD failure, plus SOFT ones when there are too many. */
export function qualityProblems(draft: DraftMap, transcript: string | null, bounds?: SizeBounds): string[] {
	const report = checkQuality(draft, transcript, bounds);
	return report.soft.length > LIMITS.maxSoftWarnings ? [...report.hard, ...report.soft] : report.hard;
}
