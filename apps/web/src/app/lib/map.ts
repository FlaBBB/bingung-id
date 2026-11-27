import type { ConceptMap } from "@/lib/types";

export type MapProposition = {
	sourceId: string;
	linkId: string;
	targetId: string;
	text: string;
};

/**
 * The reference map as readable triples.
 *
 * Same rule as the server's `composePropositions`: one proposition per
 * concept -> link -> concept path, so the reference the learner reveals is
 * exactly the set the diagnosis scores against.
 */
export function propositionsOf(map: ConceptMap): MapProposition[] {
	const label = new Map(map.nodes.map((node) => [node.id, node.label]));
	const conceptIds = new Set(
		map.nodes.filter((node) => node.type === "concept").map((node) => node.id),
	);

	const out: MapProposition[] = [];
	for (const node of map.nodes) {
		if (node.type !== "link") continue;
		const inbound = map.edges.filter((edge) => edge.target === node.id && conceptIds.has(edge.source));
		const outbound = map.edges.filter((edge) => edge.source === node.id && conceptIds.has(edge.target));
		for (const from of inbound) {
			for (const to of outbound) {
				out.push({
					sourceId: from.source,
					linkId: node.id,
					targetId: to.target,
					text: `${label.get(from.source)} --${label.get(node.id)}--> ${label.get(to.target)}`,
				});
			}
		}
	}
	return out;
}
