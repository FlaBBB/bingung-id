import { describe, expect, test } from "bun:test";
import { analyseTopics } from "@/lib/topics.ts";
import type { Source } from "@/lib/sources.ts";

const sources: Source[] = [
	{ id: "s1", kind: "text", label: "resep.txt", text: "x".repeat(100) },
	{ id: "s2", kind: "text", label: "rekursi.txt", text: "y".repeat(300) },
];

const reply = (main: number[], relation: "related" | "distant" | "unrelated", weights: [number, number]) => ({
	topics: [
		{ title: "Rendang", summary: "Masakan daging.", sources: ["s1"], weight: weights[0] },
		{ title: "Rekursi dan basis kasus", summary: "Fungsi memanggil dirinya.", sources: ["s2"], weight: weights[1] },
	],
	relations: [{ a: 1, b: 2, relation, why: "Rendang adalah masakan, rekursi adalah konsep pemrograman." }],
	main,
	label: "Topik utama: Rendang dan Rekursi",
	reason: "Dua sumber dengan subjek berbeda.",
});

describe("the gate's recommendation", () => {
	test("a model that names both sides of an unrelated pair does not preselect both", () => {
		const analysis = analyseTopics(reply([1, 2], "unrelated", [0.25, 0.75]), sources, "m", "p");
		expect(analysis.mixed).toBe(true);
		// The heavier side is kept, the outlier dropped, and the label is no longer "both".
		expect(analysis.recommendation.topicIds).toEqual(["t2"]);
		expect(analysis.recommendation.label).toBe("Rekursi dan basis kasus");
		expect(analysis.recommendation.reason).toContain("Rendang");
		expect(analysis.topics.find((topic) => topic.id === "t1")?.recommended).toBe(false);
	});

	test("a related pair stays one request: no question, everything kept", () => {
		const analysis = analyseTopics(reply([1, 2], "related", [0.5, 0.5]), sources, "m", "p");
		expect(analysis.mixed).toBe(false);
		expect(analysis.recommendation.topicIds).toEqual(["t1", "t2"]);
	});
});
