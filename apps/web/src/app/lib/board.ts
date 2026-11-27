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

/**
 * Kit-Build starts from parts, not from an empty canvas: every concept and link
 * is already on the board, shuffled once so position carries no hint. The
 * learner moves them and draws the structure.
 *
 * Deterministic order keeps the layout stable across reloads; the hash only
 * breaks the id order that would otherwise mirror the reference map.
 */
export function seedBoard(kit: Kit): BoardState {
	const parts = [
		...kit.concepts.map((concept) => ({ id: concept.id })),
		...kit.links.map((link) => ({ id: link.id })),
	];
	const hash = (id: string) => [...id].reduce((acc, char) => (acc * 33 + char.charCodeAt(0)) % 100_003, 7);
	const ordered = parts
		.map((part) => ({ ...part, key: hash(part.id) }))
		.sort((a, b) => a.key - b.key || a.id.localeCompare(b.id));

	const columns = 6;
	const nodes = ordered.map((part, index) => ({
		id: part.id,
		x: 140 + (index % columns) * 190,
		y: 100 + Math.floor(index / columns) * 96,
	}));

	return { nodes, edges: [] };
}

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
 * Kit-Build connector cards are one-input, one-output. Reusing one card for two
 * propositions makes the assembly ambiguous, so the board refuses the second
 * edge and the kit ships one card per proposition instead.
 */
export function linkSideTaken(
	edges: { id: string; source: string; target: string }[],
	kit: Kit,
	source: string,
	target: string,
): "input" | "output" | null {
	const sourceKind = kindOf(source, kit);
	const targetKind = kindOf(target, kit);

	if (sourceKind === "concept" && targetKind === "link") {
		return edges.some((edge) => edge.target === target) ? "input" : null;
	}
	if (sourceKind === "link" && targetKind === "concept") {
		return edges.some((edge) => edge.source === source) ? "output" : null;
	}
	return null;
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

/**
 * How many complete propositions the learner has drawn. A proposition is
 * concept -> link -> concept, so a link with only one side attached counts as
 * zero — the same rule `composePropositions` uses on the server.
 */
export function countPropositions(board: BoardState, kit: Kit): number {
	const map = boardToMap(board, kit);
	const seen = new Set<string>();
	const edges = map.edges.filter((edge) => {
		const key = `${edge.source}|${edge.target}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});

	let total = 0;
	for (const node of map.nodes) {
		if (node.type !== "link") continue;
		const inbound = edges.filter((edge) => edge.target === node.id).length;
		const outbound = edges.filter((edge) => edge.source === node.id).length;
		total += inbound * outbound;
	}
	return total;
}

/** Which parts from the kit have not been placed yet. */
export function unusedParts(board: BoardState, kit: Kit): Kit {
	const placed = new Set(board.nodes.map((n) => n.id));
	return {
		concepts: kit.concepts.filter((c) => !placed.has(c.id)),
		links: kit.links.filter((l) => !placed.has(l.id)),
	};
}

