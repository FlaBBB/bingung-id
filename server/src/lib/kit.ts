import type { ConceptMap, DraftMap, Proposition } from "@/lib/types.ts";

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

/** Turn an extractor draft into a graph with deterministic ids. */
export function draftToMap(draft: DraftMap): ConceptMap {
	const conceptId = new Map<string, string>();
	draft.concepts.forEach((c, i) => conceptId.set(c.key, `c${i + 1}`));

	const nodes: ConceptMap["nodes"] = draft.concepts.map((c) => ({
		id: conceptId.get(c.key)!,
		type: "concept" as const,
		label: c.label,
	}));

	const edges: ConceptMap["edges"] = [];
	const linkByLabel = new Map<string, string>();

	for (const p of draft.propositions) {
		const source = conceptId.get(p.concept);
		const target = conceptId.get(p.to);
		// Drop propositions referencing unknown concepts — never silently invent one.
		if (!source || !target) continue;

		const linkKey = p.link.trim().toLowerCase();
		let linkId = linkByLabel.get(linkKey);
		if (!linkId) {
			linkId = `l${linkByLabel.size + 1}`;
			linkByLabel.set(linkKey, linkId);
			nodes.push({ id: linkId, type: "link", label: p.link.trim() });
		}
		edges.push({ id: `e${edges.length + 1}`, source, target: linkId });
		edges.push({ id: `e${edges.length + 1}`, source: linkId, target });
	}

	return { nodes, edges };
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

	return problems;
}
