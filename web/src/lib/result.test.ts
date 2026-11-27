import { describe, expect, test } from "bun:test";
import { compareMisconceptions, mapDelta, percent } from "@/lib/result";
import type { AnswerCell, TestItemResult, TestScore } from "@/lib/types";

function itemResult(itemId: string, cell: AnswerCell): TestItemResult {
	const correct = cell === "mastery" || cell === "lucky";
	return {
		itemId,
		topic: `topic-${itemId}`,
		cell,
		correct,
		chosen: correct
			? { id: `${itemId}o1`, text: "right", correct: true }
			: {
					id: `${itemId}o2`,
					text: "wrong",
					correct: false,
					misconception: `m-${itemId}`,
					explanation: `why-${itemId}`,
				},
		correctOption: { id: `${itemId}o1`, text: "right", correct: true },
		feedback: null,
	};
}

function score(form: "pre" | "post", cells: [string, AnswerCell][]): TestScore {
	return {
		form,
		items: cells.map(([id, cell]) => itemResult(id, cell)),
		correct: cells.filter(([, cell]) => cell === "mastery" || cell === "lucky").length,
		total: cells.length,
		mastery: cells.filter(([, cell]) => cell === "mastery").length,
		lucky: cells.filter(([, cell]) => cell === "lucky").length,
		misconception: cells.filter(([, cell]) => cell === "misconception").length,
		unknown: cells.filter(([, cell]) => cell === "unknown").length,
		disclaimer: "test",
		basis: "ai_reference",
	};
}

describe("misconception outcomes", () => {
	test("only the confident-wrong cell enters the list", () => {
		const pre = score("pre", [
			["i1", "misconception"],
			["i2", "lucky"],
			["i3", "unknown"],
			["i4", "mastery"],
		]);
		const post = score("post", [
			["i1", "mastery"],
			["i2", "mastery"],
			["i3", "mastery"],
			["i4", "mastery"],
		]);

		const outcomes = compareMisconceptions(pre, post);
		expect(outcomes).toHaveLength(1);
		expect(outcomes[0]).toMatchObject({
			itemId: "i1",
			misconception: "m-i1",
			resolved: true,
		});
	});

	test("a wrong post answer stays open with its new cell", () => {
		const pre = score("pre", [["i1", "misconception"]]);
		const post = score("post", [["i1", "unknown"]]);

		const [outcome] = compareMisconceptions(pre, post);
		expect(outcome).toMatchObject({ resolved: false, postCell: "unknown" });
	});

	test("an item missing from the post form is skipped, not counted as resolved", () => {
		const pre = score("pre", [["i1", "misconception"]]);
		const post = score("post", [["i9", "mastery"]]);
		expect(compareMisconceptions(pre, post)).toEqual([]);
	});
});

describe("map delta", () => {
	test("no attempts means no delta to show", () => {
		expect(mapDelta([])).toBeNull();
	});

	test("first and latest attempt define the improvement", () => {
		const start = { iteration: 1, score: 0.25, correct: 1, missing: 3, excessive: 0, at: 1 };
		const end = { iteration: 2, score: 0.75, correct: 3, missing: 1, excessive: 1, at: 2 };
		expect(mapDelta([start, end])).toEqual({ first: 0.25, latest: 0.75, delta: 0.5, attempts: 2 });
	});
});

describe("percent", () => {
	test("rounds and never divides by zero", () => {
		expect(percent({ correct: 2, total: 3 })).toBe(67);
		expect(percent({ correct: 0, total: 0 })).toBe(0);
	});
});
