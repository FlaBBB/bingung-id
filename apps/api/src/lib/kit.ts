import type { ConceptMap, DraftConcept, DraftMap, DraftProposition, Proposition } from "@/lib/types.ts";

/**
 * Kit-Build: derive a kit from a goal map.
 *
 * The kit is the goal map decomposed into its parts — every concept and every
 * link — with all structure removed. The learner rebuilds structure from parts.
 *
 * Method: Hirashima et al. (2015). Implemented for bingung.id; see NOTICE.
 */

export type Kit = {
	concepts: { id: string; label: string }[];
	links: { id: string; label: string }[];
};

export function buildKit(map: ConceptMap): Kit {
	return {
		concepts: map.nodes.filter((n) => n.type === "concept").map((n) => ({ id: n.id, label: n.label })),
		links: map.nodes.filter((n) => n.type === "link").map((n) => ({ id: n.id, label: n.label })),
	};
}

/** Compose propositions. A link with i inbound and o outbound edges yields i*o triples. */
export function composePropositions(map: ConceptMap): Proposition[] {
	const label = new Map(map.nodes.map((n) => [n.id, n.label]));
	const conceptIds = new Set(map.nodes.filter((n) => n.type === "concept").map((n) => n.id));
	const linkIds = map.nodes.filter((n) => n.type === "link").map((n) => n.id);

	const out: Proposition[] = [];
	for (const linkId of linkIds) {
		const inbound = map.edges.filter((e) => e.target === linkId && conceptIds.has(e.source));
		const outbound = map.edges.filter((e) => e.source === linkId && conceptIds.has(e.target));
		for (const i of inbound) {
			for (const o of outbound) {
				out.push({
					sourceId: i.source,
					linkId,
					targetId: o.target,
					text: `${label.get(i.source)} --${label.get(linkId)}--> ${label.get(o.target)}`,
				});
			}
		}
	}
	return out;
}

/**
 * Turn an extractor draft into a graph with deterministic ids.
 *
 * One link node per proposition, never one shared connector: Kit-Build parts
 * are one-input/one-output, so a verb used five times ships five cards. A shared
 * connector would let a learner build several propositions with one part and
 * make the assembly ambiguous.
 */
export function draftToMap(draft: DraftMap): ConceptMap {
	const conceptId = new Map<string, string>();
	draft.concepts.forEach((c, i) => conceptId.set(c.key, `c${i + 1}`));

	const nodes: ConceptMap["nodes"] = draft.concepts.map((c) => ({
		id: conceptId.get(c.key)!,
		type: "concept" as const,
		label: c.label,
	}));

	const edges: ConceptMap["edges"] = [];
	const seenTriples = new Set<string>();

	for (const p of draft.propositions) {
		const source = conceptId.get(p.concept);
		const target = conceptId.get(p.to);
		// Drop propositions referencing unknown concepts — never silently invent one.
		if (!source || !target) continue;

		const linkKey = p.link.trim().toLowerCase();
		const triple = `${source}|${linkKey}|${target}`;
		if (seenTriples.has(triple)) continue;
		seenTriples.add(triple);

		const linkId = `l${seenTriples.size}`;
		nodes.push({ id: linkId, type: "link", label: p.link.trim() });
		edges.push({ id: `e${edges.length + 1}`, source, target: linkId });
		edges.push({ id: `e${edges.length + 1}`, source: linkId, target });
	}

	return { nodes, edges };
}

/**
 * The material a draft is grounded against, as one text or several sources kept apart.
 *
 * With several sources a span must be found inside **one** source: the concatenated text of a
 * recording and a slide deck can contain a sentence neither of them contains, and a map built on
 * that sentence is built on nothing.
 */
export type GroundingMaterial =
	| { kind: "plain"; text: string }
	| { kind: "sources"; sources: { id: string; normalised: string }[] };

/** Lowercase, letters and digits only — the way grounding compares text. */
export const normaliseForGrounding = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Accepts either shape, so single-transcript callers keep working unchanged. */
export function groundingMaterial(input: string | GroundingMaterial): GroundingMaterial {
	return typeof input === "string" ? { kind: "plain", text: normaliseForGrounding(input) } : input;
}

/**
 * Drop every proposition the transcript does not support.
 *
 * Evidence is checked first (verbatim span, so punctuation and casing are
 * normalised away); when the model omitted evidence, both concept labels must
 * still occur in the transcript. This is the cheap, deterministic guard against
 * the invented relations that automatic map extraction is known for.
 */
export function pruneUngrounded(
	draft: DraftMap,
	materialInput: string | GroundingMaterial,
): { draft: DraftMap; dropped: string[] } {
	const material = groundingMaterial(materialInput);
	/** True when a single span occurs in the material (one source, when there are several). */
	const has = (needle: string) =>
		material.kind === "plain"
			? material.text.includes(needle)
			: material.sources.some((source) => source.normalised.includes(needle));
	/** True when both labels occur in the same source. */
	const hasBoth = (a: string, b: string) =>
		material.kind === "plain"
			? material.text.includes(a) && material.text.includes(b)
			: material.sources.some((source) => source.normalised.includes(a) && source.normalised.includes(b));
	const labels = new Map(draft.concepts.map((concept) => [concept.key, concept.label]));
	const dropped: string[] = [];

	const propositions = draft.propositions.filter((proposition) => {
		const labelOf = (key: string) => labels.get(key) ?? key;
		const description = `${labelOf(proposition.concept)} --${proposition.link}--> ${labelOf(proposition.to)}`;

		const evidence = normaliseForGrounding(proposition.evidence ?? "");
		const evidenceOk = evidence.length >= 12 && has(evidence);
		const from = normaliseForGrounding(labelOf(proposition.concept));
		const to = normaliseForGrounding(labelOf(proposition.to));
		const labelsOk = from.length > 0 && to.length > 0 && hasBoth(from, to);

		if (evidenceOk || labelsOk) return true;
		dropped.push(description);
		return false;
	});


	const used = new Set(propositions.flatMap((proposition) => [proposition.concept, proposition.to]));
	return {
		draft: {
			concepts: draft.concepts.filter((concept) => used.has(concept.key)),
			propositions,
			...(draft.root && used.has(draft.root) ? { root: draft.root } : {}),
			...(draft.focusQuestion ? { focusQuestion: draft.focusQuestion } : {}),
		},
		dropped,
	};
}

/**
 * Words that name the kind of thing rather than the thing: "Big O notation" is the same idea as
 * "Big O". Any other extra word makes a different concept ("exception handling" is not
 * "exception", "linear search" is not "search").
 */
const GENERIC_WORDS: Record<string, true> = {
	notation: true,
	notasi: true,
	konsep: true,
	concept: true,
	istilah: true,
	term: true,
};
const normaliseLabel = (label: string) =>
	label
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((word) => word !== "" && !Object.hasOwn(GENERIC_WORDS, word))
		.join("");

/**
 * Repair what can be repaired without the model: the same idea labelled twice,
 * repeated triples, self-links, empty labels, concepts nobody uses.
 *
 * A rejection is a last resort, not the first answer. This runs before the
 * quality gate so the gate only sees problems a model can actually fix.
 */
export function normaliseDraft(draft: DraftMap): DraftMap {
	const kept: DraftConcept[] = [];
	const keyMap = new Map<string, string>();

	for (const concept of draft.concepts) {
		const label = concept.label.trim();
		if (!label) continue;
		const normalised = normaliseLabel(label);
		const twin = kept.find((candidate) => normaliseLabel(candidate.label) === normalised);
		if (twin) {
			keyMap.set(concept.key, twin.key);
		} else {
			kept.push({
				key: concept.key,
				label,
				...(concept.provenance ? { provenance: concept.provenance } : {}),
				...(concept.asWritten ? { asWritten: concept.asWritten } : {}),
				...(concept.note ? { note: concept.note } : {}),
			});
			keyMap.set(concept.key, concept.key);
		}
	}

	const seen = new Set<string>();
	const propositions: DraftProposition[] = [];
	for (const proposition of draft.propositions) {
		const from = keyMap.get(proposition.concept);
		const to = keyMap.get(proposition.to);
		const link = proposition.link.trim();
		if (!from || !to || link === "" || from === to) continue;

		const triple = `${from}|${link.toLowerCase()}|${to}`;
		if (seen.has(triple)) continue;
		seen.add(triple);
		propositions.push({ concept: from, link, to, evidence: proposition.evidence });
	}

	const used = new Set(propositions.flatMap((proposition) => [proposition.concept, proposition.to]));
	const root = draft.root ? keyMap.get(draft.root) : undefined;
	return {
		concepts: kept.filter((concept) => used.has(concept.key)),
		propositions,
		...(root && used.has(root) ? { root } : {}),
		...(draft.focusQuestion ? { focusQuestion: draft.focusQuestion } : {}),
	};
}

/** Quality gate. Returns problems that block freezing a draft into a map. */
export function validateDraft(draft: DraftMap): string[] {
	const problems: string[] = [];
	const keys = new Set(draft.concepts.map((c) => c.key));

	if (draft.concepts.length < 3) problems.push("fewer than 3 concepts");
	if (draft.propositions.length < 3) problems.push("fewer than 3 propositions");

	const dangling = draft.propositions.filter((p) => !keys.has(p.concept) || !keys.has(p.to));
	if (dangling.length > 0) {
		problems.push(`${dangling.length} proposition(s) reference unknown concepts`);
	}

	const selfLoop = draft.propositions.filter((p) => p.concept === p.to);
	if (selfLoop.length > 0) problems.push(`${selfLoop.length} self-referencing proposition(s)`);

	// Duplicate labels make two different ideas indistinguishable to the scorer,
	// which compares propositions by label.
	const labels = draft.concepts.map((concept) => concept.label.trim().toLowerCase());
	const duplicateLabels = labels.filter((label, index) => labels.indexOf(label) !== index);
	if (duplicateLabels.length > 0) {
		problems.push(`duplicate concept label(s): ${[...new Set(duplicateLabels)].join(", ")}`);
	}

	// A concept nobody relates is a parked word, not part of the map.
	const used = new Set(
		draft.propositions.flatMap((proposition) => [proposition.concept, proposition.to]),
	);
	const orphans = draft.concepts.filter((concept) => !used.has(concept.key));
	if (orphans.length > 0) {
		problems.push(`${orphans.length} concept(s) appear in no proposition: ${orphans.map((o) => o.label).join(", ")}`);
	}

	// A concept labelled "Big O" next to "Big O notation" is the same idea twice;
	// coreference failure is the most common concept-level error in automatic
	// map extraction (Galletti et al., LDK 2025).
	/** The words of a label, so "Big O" and "Big O notation" are the same words and nothing else is. */
	const words = (label: string) =>
		new Set(
			label
				.toLowerCase()
				.split(/[^\p{L}\p{N}]+/u)
				.filter((word) => word.length >= 2),
		);
	const labelWords = draft.concepts.map((concept) => words(concept.label));
	const isSubset = (a: Set<string>, b: Set<string>) => [...a].every((word) => b.has(word));
	const nearDuplicates: string[] = [];
	for (let i = 0; i < labelWords.length; i += 1) {
		for (let j = i + 1; j < labelWords.length; j += 1) {
			const a = labelWords[i]!;
			const b = labelWords[j]!;
			if (a.size === 0 || b.size === 0 || a.size === b.size) continue;
			if (isSubset(a, b) || isSubset(b, a)) {
				nearDuplicates.push(`${draft.concepts[i]!.label} / ${draft.concepts[j]!.label}`);
			}
		}
	}
	if (nearDuplicates.length > 0) {
		problems.push(`near-duplicate concept label(s): ${nearDuplicates.join(", ")}`);
	}

	const seen = new Set<string>();
	const duplicates: string[] = [];
	for (const proposition of draft.propositions) {
		const key = `${proposition.concept}|${proposition.link.trim().toLowerCase()}|${proposition.to}`;
		if (seen.has(key)) duplicates.push(key);
		seen.add(key);
	}
	if (duplicates.length > 0) {
		problems.push(`${duplicates.length} duplicate proposition(s)`);
	}

	const sentences = draft.concepts.filter((concept) => concept.label.trim().split(/\s+/).length > 5);
	if (sentences.length > 0) {
		problems.push(`concept label(s) read like sentences: ${sentences.map((c) => c.label).join(", ")}`);
	}

	return problems;
}
