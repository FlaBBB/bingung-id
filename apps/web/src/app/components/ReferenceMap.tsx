import { createMemo, For } from "solid-js";
import dagre from "dagre";
import { edgeEndpoints, straightPath, type Box } from "@/lib/edges";
import type { ConceptMap } from "@/lib/types";

/**
 * Read-only drawing of the reference map.
 *
 * Layout follows what the graph-reading literature keeps finding: a
 * left-to-right hierarchy (general → specific), straight edges, few crossings,
 * short labels, and a small chevron for direction. Curved edges were removed
 * because they measurably slow path tracing (Xu et al. 2012; Couch 2015).
 */

const CONCEPT_W = 128;
const CONCEPT_H = 34;
const LINK_H = 24;

function linkWidth(label: string): number {
	return Math.min(200, Math.max(56, label.length * 6.2 + 18));
}

type LaidNode = {
	id: string;
	label: string;
	type: "concept" | "link";
	x: number;
	y: number;
	w: number;
	h: number;
};

type LaidEdge = { id: string; d: string };

type Drawing = { width: number; height: number; nodes: LaidNode[]; edges: LaidEdge[] };

function draw(map: ConceptMap): Drawing {
	const graph = new dagre.graphlib.Graph();
	graph.setDefaultEdgeLabel(() => ({}));
	graph.setGraph({ rankdir: "LR", nodesep: 28, ranksep: 70, marginx: 18, marginy: 18 });

	for (const node of map.nodes) {
		graph.setNode(node.id, {
			width: node.type === "link" ? linkWidth(node.label) : CONCEPT_W,
			height: node.type === "link" ? LINK_H : CONCEPT_H,
		});
	}
	for (const edge of map.edges) graph.setEdge(edge.source, edge.target);

	dagre.layout(graph);

	const nodes: LaidNode[] = map.nodes.map((node) => {
		const position = graph.node(node.id) as { x: number; y: number; width: number; height: number };
		return {
			id: node.id,
			label: node.label,
			type: node.type,
			x: position.x,
			y: position.y,
			w: position.width,
			h: position.height,
		};
	});

	const boxes = new Map<string, Box>(
		nodes.map((node) => [node.id, { x: node.x - node.w / 2, y: node.y - node.h / 2, w: node.w, h: node.h }]),
	);

	const edges: LaidEdge[] = [];
	for (const edge of map.edges) {
		const from = boxes.get(edge.source);
		const to = boxes.get(edge.target);
		if (!from || !to) continue;
		edges.push({ id: edge.id, d: straightPath(edgeEndpoints(from, to)) });
	}

	return { width: graph.graph().width ?? 640, height: graph.graph().height ?? 320, nodes, edges };
}

export default function ReferenceMap(props: { map: ConceptMap }) {
	const drawing = createMemo(() => draw(props.map));

	return (
		<div class="overflow-auto border border-border bg-background">
			<svg
				role="img"
				aria-label="Reference concept map"
				class="h-auto w-full"
				viewBox={`0 0 ${drawing().width} ${drawing().height}`}
				preserveAspectRatio="xMidYMid meet"
			>
				<defs>
					<marker
						id="ref-arrow"
						viewBox="0 0 10 10"
						refX="8"
						refY="5"
						markerWidth="6"
						markerHeight="6"
						orient="auto-start-reverse"
						markerUnits="strokeWidth"
					>
						<path
							d="M 1.5 1.5 L 8 5 L 1.5 8.5"
							fill="none"
							stroke="var(--color-edge-complete)"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</marker>
				</defs>

				{/* edges first so nodes cover the line ends */}
				<For each={drawing().edges}>
					{(edge) => (
						<path
							d={edge.d}
							fill="none"
							stroke="var(--color-edge-complete)"
							stroke-width="1.4"
							marker-end="url(#ref-arrow)"
						/>
					)}
				</For>

				<For each={drawing().nodes}>
					{(node) => (
					<g>
						<rect
							x={node.x - node.w / 2}
							y={node.y - node.h / 2}
							width={node.w}
							height={node.h}
							rx={node.type === "link" ? 12 : 0}
							fill={node.type === "link" ? "var(--color-accent)" : "var(--color-card)"}
							stroke={node.type === "link" ? "var(--color-primary)" : "var(--color-border)"}
							stroke-width="1"
						/>
						<text
							x={node.x}
							y={node.y}
							text-anchor="middle"
							dominant-baseline="central"
							font-size={node.type === "link" ? "10" : "11"}
							font-family={node.type === "link" ? "var(--font-mono)" : "var(--font-sans)"}
							fill={node.type === "link" ? "var(--color-primary)" : "var(--color-foreground)"}
						>
							{node.label}
						</text>
					</g>
					)}
				</For>
			</svg>
		</div>
	);
}
