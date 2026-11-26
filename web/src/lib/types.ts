export type ConceptNode = { id: string; type: "concept"; label: string };
export type LinkNode = { id: string; type: "link"; label: string };
export type MapNode = ConceptNode | LinkNode;
export type MapEdge = { id: string; source: string; target: string };
export type ConceptMap = { nodes: MapNode[]; edges: MapEdge[] };

export type DraftConcept = { key: string; label: string };
export type DraftProposition = { concept: string; link: string; to: string };
export type DraftMap = { concepts: DraftConcept[]; propositions: DraftProposition[] };

export type Kit = {
	concepts: { id: string; label: string }[];
	links: { id: string; label: string }[];
};

export type ExtractResponse = {
	draft: DraftMap;
	map: ConceptMap | null;
	kit: Kit | null;
	problems: string[];
	model: string;
	promptVersion: string;
	durationMs: number;
};

export type Proposition = { sourceId: string; linkId: string; targetId: string; text: string };
export type Verdict = "correct" | "missing" | "excessive";

export type DiagnosisItem = { proposition: Proposition; verdict: Verdict };

export type DiagnosisResponse = {
	items: DiagnosisItem[];
	correct: number;
	missing: number;
	excessive: number;
	score: number;
	totalGoalPropositions: number;
	totalLearnerPropositions: number;
	basis: string;
	disclaimer: string;
};

/**
 * Compose propositions client-side so the kit screen can preview counts without
 * a round-trip. Mirrors server/src/lib/kit.ts — the server remains the authority.
 */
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
