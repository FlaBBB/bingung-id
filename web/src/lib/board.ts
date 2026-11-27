import type { ConceptMap, Kit, MapEdge, MapNode } from "@/lib/types";

/**
 * Board model.
 *
 * A Kit-Build board is bipartite: learners connect concept -> link -> concept.
 * The board holds nodes at arbitrary positions and the edges the learner drew.
 * Two helpers matter:
 *   - `fragmentsOf` tells the UI whether each connection is semantically possible
 *   - `boardToMap` converts a board into the plain map the server diagnoses
 */

export type PlacedNode = { id: string; x: number; y: number };

export type BoardState = {
	nodes: PlacedNode[];
	edges: { id: string; source: string; target: string }[];
};

export const EMPTY_BOARD: BoardState = { nodes: [], edges: [] };

export type FragmentStatus =
	/** concept -> link, still waiting for the outgoing side */
	| "open"
	/** link -> concept, completes a proposition */
	| "closed"
	/** two links or two concepts joined: never meaningful in Kit-Build */
	| "invalid";

export function kindOf(nodeId: string, kit: Kit): "concept" | "link" | null {
	if (kit.concepts.some((c) => c.id === nodeId)) return "concept";
	if (kit.links.some((l) => l.id === nodeId)) return "link";
	return null;
}

export function labelOf(nodeId: string, kit: Kit): string {
	return (
		kit.concepts.find((c) => c.id === nodeId)?.label ??
		kit.links.find((l) => l.id === nodeId)?.label ??
		nodeId
	);
}

/**
 * Classify one drawn connection. Kit-Build only allows alternating nodes, so a
 * concept->concept or link->link edge is a structural error, not a diagnosis
 * result. Returning it here keeps the UI from silently accepting nonsense.
 */
export function fragmentStatus(
	edge: { source: string; target: string },
	kit: Kit,
): FragmentStatus {
	const a = kindOf(edge.source, kit);
	const b = kindOf(edge.target, kit);
	if (!a || !b) return "invalid";
	if (a === b) return "invalid";
	return a === "concept" && b === "link" ? "open" : "closed";
}

/**
 * Convert a board into a ConceptMap. Only nodes the learner placed appear; the
 * learner's own edges are kept verbatim so extra relations survive to diagnosis.
 */
export function boardToMap(board: BoardState, kit: Kit): ConceptMap {
	const nodes: MapNode[] = [];
	for (const placed of board.nodes) {
		const kind = kindOf(placed.id, kit);
		if (!kind) continue;
		nodes.push({ id: placed.id, type: kind, label: labelOf(placed.id, kit) });
	}

	const edges: MapEdge[] = board.edges
		.filter((e) => fragmentStatus(e, kit) !== "invalid")
		.map((e) => ({ id: e.id, source: e.source, target: e.target }));

	return { nodes, edges };
}

/** How many complete propositions the learner has drawn so far. */
export function countPropositions(board: BoardState, kit: Kit): number {
	const out = board.edges.filter((e) => fragmentStatus(e, kit) === "closed");
	return new Set(out.map((e) => `${e.source}|${e.target}`)).size;
}

/** Which parts from the kit have not been placed yet. */
export function unusedParts(board: BoardState, kit: Kit): Kit {
	const placed = new Set(board.nodes.map((n) => n.id));
	return {
		concepts: kit.concepts.filter((c) => !placed.has(c.id)),
		links: kit.links.filter((l) => !placed.has(l.id)),
	};
}

