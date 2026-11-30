import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { lessonSession } from "@/lib/db/schema.ts";
import {
	fingerprint,
	findSession,
	issueSession,
	issuedMapFor,
	itemsFingerprint,
	mapFingerprint,
	publicItems,
} from "@/lib/sessions.ts";
import type { ConceptMap, TestItem } from "@/lib/types.ts";
import { app } from "@/index.ts";

/**
 * What the server keeps, and what a client can do with it.
 *
 * The two properties that matter: the projection strips every answer-shaped field, and the
 * fingerprint is stable under key order — otherwise the same item set issued once would
 * never match itself on the way back.
 */

let counter = 0;
function uniqueEmail(): string {
	counter += 1;
	return `session${counter}-${Date.now()}@example.com`;
}

async function signUp(): Promise<{ cookie: string; userId: string }> {
	const response = await app.handle(
		new Request("http://localhost:3000/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name: "Session", email: uniqueEmail(), password: "password123" }),
		}),
	);
	expect(response.status).toBe(200);
	const body = (await response.json()) as { user?: { id?: string } };
	return { cookie: response.headers.get("set-cookie")!.split(";")[0]!, userId: body.user?.id ?? "" };
}

const ITEMS: TestItem[] = [
	{
		id: "i1",
		topic: "Inheritance",
		pre: {
			stem: "What does a subclass get from its superclass?",
			options: [
				{ id: "i1o1", text: "Attributes and methods", correct: true },
				{
					id: "i1o2",
					text: "Only the constructor",
					correct: false,
					misconception: "inheritance copies the constructor only",
					explanation: "All non-private members are inherited, not just the constructor.",
				},
			],
		},
		post: {
			stem: "Why does Mahasiswa inherit from Person?",
			options: [
				{ id: "i1o3", text: "To reuse name and age", correct: true },
				{ id: "i1o4", text: "To hide its data", correct: false, misconception: "inheritance hides data" },
			],
		},
	},
];

const MAP: ConceptMap = {
	nodes: [
		{ id: "c1", type: "concept", label: "Inheritance" },
		{ id: "l1", type: "link", label: "reuses" },
		{ id: "c2", type: "concept", label: "Methods" },
	],
	edges: [
		{ id: "e1", source: "c1", target: "l1" },
		{ id: "e2", source: "l1", target: "c2" },
	],
};

describe("the projection the browser receives", () => {
	test("no option carries correct, misconception or explanation", () => {
		const [item] = publicItems(ITEMS);
		const keys = new Set<string>();
		for (const form of [item!.pre, item!.post]) {
			for (const option of form.options) {
				for (const key of Object.keys(option)) keys.add(key);
			}
		}
		expect([...keys].sort()).toEqual(["id", "text"]);
	});

	test("stems, topics and option order survive", () => {
		const [item] = publicItems(ITEMS);
		expect(item!.topic).toBe("Inheritance");
		expect(item!.pre.stem).toBe(ITEMS[0]!.pre.stem);
		expect(item!.post.options.map((option) => option.id)).toEqual(["i1o3", "i1o4"]);
	});
});

describe("fingerprints", () => {
	test("key order does not change the hash", () => {
		expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }));
		expect(fingerprint({ nested: { x: 1, y: [1, 2] } })).toBe(fingerprint({ nested: { y: [1, 2], x: 1 } }));
	});

	test("array order does change it", () => {
		expect(fingerprint([1, 2])).not.toBe(fingerprint([2, 1]));
	});

	test("an answer change does not change the item fingerprint, a text change does", () => {
		const base = itemsFingerprint(ITEMS);
		const flipped: TestItem[] = [
			{ ...ITEMS[0]!, pre: { ...ITEMS[0]!.pre, options: [{ id: "i1o1", text: "Attributes and methods", correct: false }, ITEMS[0]!.pre.options[1]!] } },
		];
		expect(itemsFingerprint(flipped)).toBe(base);

		const reworded: TestItem[] = [{ ...ITEMS[0]!, post: { ...ITEMS[0]!.post, stem: "Different question" } }];
		expect(itemsFingerprint(reworded)).not.toBe(base);
	});

	test("a map fingerprint ignores nothing it should and moves with an edge", () => {
		const base = mapFingerprint(MAP);
		expect(mapFingerprint({ nodes: MAP.nodes, edges: MAP.edges })).toBe(base);
		expect(mapFingerprint({ nodes: MAP.nodes, edges: [MAP.edges[0]!] })).not.toBe(base);
	});
});

describe("issued content round-trips", () => {
	test("issueSession stores once per fingerprint and returns the same id", async () => {
		const { userId } = await signUp();
		const key = itemsFingerprint(ITEMS);
		const first = await issueSession(userId, "items", key, ITEMS);
		const second = await issueSession(userId, "items", key, ITEMS);
		expect(first).toBe(second);
		expect(first).not.toBe("");

		const rows = await db.select().from(lessonSession).where(eq(lessonSession.userId, userId));
		expect(rows).toHaveLength(1);
	});

	test("findSession returns the answers for the exact fingerprint only", async () => {
		const { userId } = await signUp();
		await issueSession(userId, "items", itemsFingerprint(ITEMS), ITEMS);

		const found = await findSession<TestItem[]>(userId, "items", itemsFingerprint(ITEMS));
		expect(found?.[0]?.pre.options[0]?.correct).toBe(true);

		const edited: TestItem[] = [{ ...ITEMS[0]!, pre: { ...ITEMS[0]!.pre, stem: "Edited" } }];
		expect(await findSession(userId, "items", itemsFingerprint(edited))).toBeNull();
	});

	test("another account cannot read this one's content", async () => {
		const a = await signUp();
		const b = await signUp();
		await issueSession(a.userId, "items", itemsFingerprint(ITEMS), ITEMS);
		expect(await findSession(b.userId, "items", itemsFingerprint(ITEMS))).toBeNull();
	});

	test("issuedMapFor finds the issued map by node ids, so label edits still match", async () => {
		const { userId } = await signUp();
		await issueSession(userId, "map", mapFingerprint(MAP), { map: MAP, kit: null });

		const edited: ConceptMap = {
			nodes: MAP.nodes.map((node) => (node.id === "c2" ? { ...node, label: "Method calls" } : node)),
			edges: [MAP.edges[0]!],
		};
		const found = await issuedMapFor(
			userId,
			edited.nodes.map((node) => node.id),
		);
		expect(found?.nodes.find((node) => node.id === "c2")?.label).toBe("Methods");
		expect(found?.edges).toHaveLength(2);
	});

	test("a board with unknown node ids matches nothing", async () => {
		const { userId } = await signUp();
		await issueSession(userId, "map", mapFingerprint(MAP), { map: MAP, kit: null });
		expect(await issuedMapFor(userId, ["x1", "x2"])).toBeNull();
	});
});
