import { describe, expect, test } from "bun:test";
import {
	boardToMap,
	countPropositions,
	fragmentStatus,
	linkSideTaken,
	seedBoard,
	unusedParts,
} from "@/lib/board";
import { boxIntersection, edgeEndpoints } from "@/lib/edges";
import type { Kit } from "@/lib/types";

const kit: Kit = {
	concepts: [
		{ id: "c1", label: "inheritance" },
		{ id: "c2", label: "reuse" },
	],
	links: [{ id: "l1", label: "bertujuan" }],
};

describe("connection legality", () => {
	test("concept -> link is open, link -> concept is closed", () => {
		expect(fragmentStatus({ source: "c1", target: "l1" }, kit)).toBe("open");
		expect(fragmentStatus({ source: "l1", target: "c2" }, kit)).toBe("closed");
	});

	test("same-kind and unknown nodes are invalid", () => {
		expect(fragmentStatus({ source: "c1", target: "c2" }, kit)).toBe("invalid");
		expect(fragmentStatus({ source: "l1", target: "l1" }, kit)).toBe("invalid");
		expect(fragmentStatus({ source: "c1", target: "nope" }, kit)).toBe("invalid");
	});
});

describe("board to map", () => {
	test("keeps the learner's own edges and drops illegal ones", () => {
		const board = {
			nodes: [
				{ id: "c1", x: 0, y: 0 },
				{ id: "l1", x: 100, y: 0 },
				{ id: "c2", x: 200, y: 0 },
			],
			edges: [
				{ id: "e1", source: "c1", target: "l1" },
				{ id: "e2", source: "l1", target: "c2" },
				{ id: "e3", source: "c1", target: "c2" },
			],
		};

		const map = boardToMap(board, kit);
		expect(map.nodes).toHaveLength(3);
		expect(map.edges.map((edge) => edge.id)).toEqual(["e1", "e2"]);
	});

	test("a placed node outside the kit is not silently invented", () => {
		const map = boardToMap({ nodes: [{ id: "ghost", x: 0, y: 0 }], edges: [] }, kit);
		expect(map.nodes).toEqual([]);
	});

	test("only a complete concept-link-concept triple counts", () => {
		const nodes = [
			{ id: "c1", x: 0, y: 0 },
			{ id: "l1", x: 100, y: 0 },
			{ id: "c2", x: 200, y: 0 },
		];
		const complete = {
			nodes,
			edges: [
				{ id: "e1", source: "c1", target: "l1" },
				{ id: "e2", source: "l1", target: "c2" },
			],
		};
		expect(countPropositions(complete, kit)).toBe(1);

		const half = { nodes, edges: [{ id: "e1", source: "l1", target: "c2" }] };
		expect(countPropositions(half, kit)).toBe(0);
	});

	test("one link with two inbound concepts yields two propositions", () => {
		const board = {
			nodes: [
				{ id: "c1", x: 0, y: 0 },
				{ id: "l1", x: 100, y: 0 },
				{ id: "c2", x: 200, y: 0 },
				{ id: "c3", x: 300, y: 0 },
			],
			edges: [
				{ id: "e1", source: "c1", target: "l1" },
				{ id: "e2", source: "c3", target: "l1" },
				{ id: "e3", source: "l1", target: "c2" },
			],
		};
		const bigKit: Kit = {
			concepts: [
				{ id: "c1", label: "a" },
				{ id: "c2", label: "b" },
				{ id: "c3", label: "c" },
			],
			links: [{ id: "l1", label: "relates" }],
		};
		expect(countPropositions(board, bigKit)).toBe(2);
	});

	test("unused parts are what the tray still shows", () => {
		const unused = unusedParts({ nodes: [{ id: "c1", x: 0, y: 0 }], edges: [] }, kit);
		expect(unused.concepts.map((concept) => concept.id)).toEqual(["c2"]);
		expect(unused.links.map((link) => link.id)).toEqual(["l1"]);
	});
});

describe("link cards", () => {
	test("an input is taken once per card", () => {
		const edges = [{ id: "e1", source: "c1", target: "l1" }];
		expect(linkSideTaken(edges, kit, "c2", "l1")).toBe("input");
		expect(linkSideTaken(edges, kit, "c2", "l2")).toBeNull();
	});

	test("an output is taken once per card", () => {
		const edges = [{ id: "e1", source: "l1", target: "c2" }];
		expect(linkSideTaken(edges, kit, "l1", "c1")).toBe("output");
		expect(linkSideTaken(edges, kit, "l2", "c1")).toBeNull();
	});

	test("concept to concept is not a link-card question", () => {
		expect(linkSideTaken([], kit, "c1", "c2")).toBeNull();
	});
});

describe("edge geometry", () => {
	test("a ray leaves the box through the side it points at", () => {
		const box = { x: 0, y: 0, w: 100, h: 40 };
		expect(boxIntersection(box, { x: 400, y: 20 })).toEqual({ x: 100, y: 20 });
		expect(boxIntersection(box, { x: 50, y: -400 })).toEqual({ x: 50, y: 0 });
	});

	test("endpoints sit on both boxes, not inside them", () => {
		const left = { x: 0, y: 0, w: 100, h: 40 };
		const right = { x: 200, y: 0, w: 100, h: 40 };
		const edge = edgeEndpoints(left, right);
		expect(edge.sx).toBe(100);
		expect(edge.tx).toBe(200);
		expect(edge.sy).toBe(20);
		expect(edge.ty).toBe(20);
	});
});

describe("seeded workspace", () => {
	test("every kit part starts on the canvas exactly once", () => {
		const board = seedBoard(kit);
		const ids = board.nodes.map((node) => node.id).sort();
		expect(ids).toEqual(["c1", "c2", "l1"]);
		expect(new Set(ids).size).toBe(board.nodes.length);
		expect(board.edges).toEqual([]);
	});

	test("no two parts start on the same point", () => {
		const board = seedBoard(kit);
		const points = new Set(board.nodes.map((node) => `${node.x}:${node.y}`));
		expect(points.size).toBe(board.nodes.length);
	});

	test("seeding is deterministic across reloads", () => {
		expect(seedBoard(kit).nodes).toEqual(seedBoard(kit).nodes);
	});
});
