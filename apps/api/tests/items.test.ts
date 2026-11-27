import { describe, expect, test } from "bun:test";
import { answerCell, parseItems, scoreTest, validateItems } from "@/lib/items.ts";
import type { TestAnswer, TestItem, TestOption } from "@/lib/types.ts";

function option(id: string, correct: boolean): TestOption {
	return correct
		? { id, text: "correct answer", correct: true }
		: {
				id,
				text: `wrong answer ${id}`,
				correct: false,
				misconception: `misconception ${id}`,
				explanation: `what is actually true for ${id}`,
			};
}

function item(n: number): TestItem {
	const options = (prefix: string): TestOption[] => [
		option(`${prefix}o1`, true),
		option(`${prefix}o2`, false),
		option(`${prefix}o3`, false),
		option(`${prefix}o4`, false),
	];
	return {
		id: `i${n}`,
		topic: `topic ${n}`,
		pre: { stem: `pre question ${n}`, options: options(`i${n}`) },
		post: { stem: `post question ${n}`, options: options(`i${n}`) },
	};
}

describe("item drafting", () => {
	test("parseItems normalises ids and keeps misconception tags", () => {
		const raw = {
			items: [
				{
					topic: "overriding",
					pre: { stem: "pre?", options: [{ text: "a", correct: true }, { text: "b", correct: false, misconception: "m", explanation: "e" }] },
					post: { stem: "post?", options: [{ text: "c", correct: true }, { text: "d", correct: false, misconception: "m", explanation: "e" }] },
				},
			],
		};

		const draft = parseItems(raw);
		expect(draft.items[0]!.id).toBe("i1");
		expect(draft.items[0]!.pre.options.map((o) => o.id)).toEqual(["i1o1", "i1o2"]);
		expect(draft.items[0]!.pre.options[1]!.misconception).toBe("m");
	});

	test("parseItems rejects an item with no post form", () => {
		const raw = { items: [{ topic: "t", pre: { stem: "s", options: [{ text: "a", correct: true }] } }] };
		expect(() => parseItems(raw)).toThrow(/post is missing/);
	});

	test("an offset keeps batched ids unique", () => {
		const raw = {
			items: [
				{
					topic: "t",
					pre: { stem: "pre?", options: [{ text: "a", correct: true }] },
					post: { stem: "post?", options: [{ text: "b", correct: true }] },
				},
			],
		};
		const draft = parseItems(raw, 2);
		expect(draft.items[0]!.id).toBe("i3");
		expect(draft.items[0]!.pre.options[0]!.id).toBe("i3o1");
	});

	test("validateItems flags the three ways an item set is unusable", () => {
		const broken = [item(1), item(2), item(3), item(4), item(5)];
		broken[0]!.pre.options[0]!.correct = false; // no correct option left in form
		broken[1]!.post.options[1]!.explanation = undefined; // distractor without explanation
		broken[2]!.post.stem = broken[2]!.pre.stem; // parallel form copied verbatim
		broken[3]!.pre.options[2]!.text = broken[3]!.pre.options[1]!.text; // duplicate option text

		const problems = validateItems({ items: broken });
		expect(problems.some((p) => p.includes("i1.pre") && p.includes("correct options"))).toBe(true);
		expect(problems.some((p) => p.includes("i2.post.i2o2") && p.includes("explanation"))).toBe(true);
		expect(problems.some((p) => p.includes("i3") && p.includes("parallel forms"))).toBe(true);
		expect(problems.some((p) => p.includes("i4.pre") && p.includes("duplicate option text"))).toBe(true);
	});

	test("a complete five-item set has no problems", () => {
		expect(validateItems({ items: [item(1), item(2), item(3), item(4), item(5)] })).toEqual([]);
	});
});

describe("test scoring", () => {
	const items = [item(1), item(2), item(3), item(4)];

	test("the four cells: mastery, lucky, misconception, unknown", () => {
		const answers: TestAnswer[] = [
			{ itemId: "i1", optionId: "i1o1", confidence: "confident" }, // right + sure
			{ itemId: "i2", optionId: "i2o1", confidence: "unsure" }, // right + unsure
			{ itemId: "i3", optionId: "i3o2", confidence: "confident" }, // wrong + sure
			{ itemId: "i4", optionId: "i4o3", confidence: "unsure" }, // wrong + unsure
		];

		const score = scoreTest(items, "pre", answers);
		expect(score).toMatchObject({
			form: "pre",
			total: 4,
			correct: 2,
			mastery: 1,
			lucky: 1,
			misconception: 1,
			unknown: 1,
		});
	});

	test("feedback is attached to wrong answers, never to correct ones", () => {
		const answers: TestAnswer[] = [
			{ itemId: "i1", optionId: "i1o1", confidence: "confident" },
			{ itemId: "i2", optionId: "i2o2", confidence: "unsure" },
			{ itemId: "i3", optionId: "i3o2", confidence: "confident" },
			{ itemId: "i4", optionId: "i4o1", confidence: "confident" },
		];

		const score = scoreTest(items, "pre", answers);
		const feedback = score.items.map((r) => r.feedback);
		expect(feedback[0]).toBeNull();
		expect(feedback[1]).toContain("misconception i2o2"); // unsure still gets the "what is true" line
		expect(feedback[2]).toContain("what is actually true for i3o2");
	});

	test("correctness comes from the item set, in the form that was asked", () => {
		const answer: TestAnswer[] = [
			{ itemId: "i1", optionId: "i1o1", confidence: "confident" },
			{ itemId: "i2", optionId: "i2o1", confidence: "confident" },
			{ itemId: "i3", optionId: "i3o1", confidence: "confident" },
			{ itemId: "i4", optionId: "i4o1", confidence: "confident" },
		];

		expect(scoreTest(items, "pre", answer).correct).toBe(4);
		expect(scoreTest(items, "post", answer).correct).toBe(4);
	});

	test("a missing answer or an unknown option is a caller bug, not a score", () => {
		const partial: TestAnswer[] = [{ itemId: "i1", optionId: "i1o1", confidence: "confident" }];
		expect(() => scoreTest(items, "pre", partial)).toThrow(/missing answer for i2/);

		const wrongOption: TestAnswer[] = items.map((i) => ({
			itemId: i.id,
			optionId: `${i.id}o99`,
			confidence: "confident" as const,
		}));
		expect(() => scoreTest(items, "pre", wrongOption)).toThrow(/not part of i1.pre/);
	});

	test("answerCell keeps the misconception cell narrow", () => {
		expect(answerCell(false, "confident")).toBe("misconception");
		expect(answerCell(false, "unsure")).toBe("unknown");
		expect(answerCell(true, "confident")).toBe("mastery");
		expect(answerCell(true, "unsure")).toBe("lucky");
	});
});
