import dagre from "dagre";
import type { BoardState, PlacedNode } from "@/lib/board";

/**
 * Auto-layout for the board.
 *
 * Uses dagre, the same layout engine and the same parameters as kitbuild-cf
 * (rankdir LR, nodesep 40, ranksep 60) so the result reads the same way.
 * dagre is plain JS, so nothing here depends on React.
 */

export const NODE_W = 132;
export const NODE_H = 36;

const DAGRE = { nodesep: 40, ranksep: 60, nodeWidth: 150, nodeHeight: 50 } as const;

/**
 * Lay out every placed node according to the connections drawn so far.
 * Nodes with no connection are parked in a row underneath, otherwise dagre would
 * stack them all at the origin.
 */
export function layoutBoard(board: BoardState): PlacedNode[] {
	if (board.nodes.length === 0) return [];

	const g = new dagre.graphlib.Graph();
	g.setDefaultEdgeLabel(() => ({}));
	g.setGraph({ rankdir: "LR", nodesep: DAGRE.nodesep, ranksep: DAGRE.ranksep });

	const placedIds = new Set(board.nodes.map((n) => n.id));

	for (const node of board.nodes) {
		g.setNode(node.id, { width: DAGRE.nodeWidth, height: DAGRE.nodeHeight });
	}

	const linked = new Set<string>();
	for (const edge of board.edges) {
		if (!placedIds.has(edge.source) || !placedIds.has(edge.target)) continue;
		g.setEdge(edge.source, edge.target);
		linked.add(edge.source);
		linked.add(edge.target);
	}

	dagre.layout(g);

	const laidOut: PlacedNode[] = [];
	for (const node of board.nodes) {
		const pos = g.node(node.id);
		laidOut.push({
			id: node.id,
			x: Math.round(pos.x),
			y: Math.round(pos.y),
		});
	}

	// Park disconnected nodes in a tidy row below the graph so they stay reachable.
	const connected = laidOut.filter((n) => linked.has(n.id));
	const loose = laidOut.filter((n) => !linked.has(n.id));
	if (loose.length > 0) {
		const baseY = connected.length > 0 ? Math.max(...connected.map((n) => n.y)) + 110 : 70;
		const perRow = Math.max(3, Math.ceil(Math.sqrt(loose.length * 2)));
		loose.forEach((n, i) => {
			n.x = 90 + (i % perRow) * (NODE_W + 28);
			n.y = baseY + Math.floor(i / perRow) * (NODE_H + 34);
		});
	}

	return laidOut;
}

/** Grid arrangement used when parts are first added, so a big tray does not pile up. */
export function gridPlacement(index: number, perRow = 5): { x: number; y: number } {
	return {
		x: 110 + (index % perRow) * (NODE_W + 30),
		y: 80 + Math.floor(index / perRow) * (NODE_H + 40),
	};
}
