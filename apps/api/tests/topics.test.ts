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

	test("a related pair is one subject: no question, one topic, everything kept", () => {
		const analysis = analyseTopics(reply([1, 2], "related", [0.5, 0.5]), sources, "m", "p");
		expect(analysis.mixed).toBe(false);
		// The gate's job is to find separations, not to outline the request: two related topics are
		// one subject, and a list of them would look like a choice the learner never has to make.
		expect(analysis.topics).toHaveLength(1);
		expect(analysis.topics[0]!.title).toBe("Rendang dan Rekursi");
		expect(analysis.topics[0]!.sources).toEqual(["s1", "s2"]);
		expect(analysis.topics[0]!.weight).toBe(1);
		expect(analysis.recommendation.topicIds).toEqual(["t1"]);
	});

	test("a lecture split into theory and practice sections is one topic, not three", () => {
		// The measured reply for the 4 820-word Big O lecture: three sections of one session, all
		// judged related. Left alone it reads as a menu of three different subjects.
		const analysis = analyseTopics(
			{
				topics: [
					{
						title: "Big O Notation: Konsep dan Empat Kelas Utama",
						summary: "Big O mengukur jumlah tahapan terhadap ukuran data N.",
						sources: ["s1"],
						weight: 0.45,
					},
					{
						title: "Praktik Big O(1) dan O(N) dalam Python",
						summary: "O(1) lewat indeks, O(N) lewat pencarian sekuensial.",
						sources: ["s1"],
						weight: 0.25,
					},
					{
						title: "Praktik Big O(N^2) dan O(log N) dalam Python",
						summary: "O(N^2) lewat nested loop, O(log N) lewat binary search.",
						sources: ["s1"],
						weight: 0.3,
					},
				],
				relations: [
					{ a: 1, b: 2, relation: "related", why: "" },
					{ a: 1, b: 3, relation: "related", why: "" },
					{ a: 2, b: 3, relation: "related", why: "" },
				],
				main: [1, 2, 3],
				label: "Topik utama: Big O Notation",
				reason: "Seluruh materi adalah satu sesi tentang Big O Notation.",
			},
			sources,
			"m",
			"p",
		);
		expect(analysis.mixed).toBe(false);
		expect(analysis.topics).toHaveLength(1);
		expect(analysis.topics[0]!.title).toBe("Big O Notation");
		expect(analysis.topics[0]!.summary).toContain("nested loop");
		expect(analysis.recommendation.label).toBe("Big O Notation");
		expect(analysis.recommendation.reason).toContain("satu sesi");
	});

	test("a label without a prefix is already a title", () => {
		const analysis = analyseTopics(
			{
				topics: [
					{ title: "Struktur data", summary: "Stack dan queue.", sources: ["s1"], weight: 0.6 },
					{ title: "Stack", summary: "LIFO.", sources: ["s1"], weight: 0.4 },
				],
				relations: [{ a: 1, b: 2, relation: "related", why: "" }],
				main: [1, 2],
				label: "Struktur data",
				reason: "",
			},
			sources,
			"m",
			"p",
		);
		expect(analysis.topics).toHaveLength(1);
		expect(analysis.topics[0]!.title).toBe("Struktur data");
	});
});
