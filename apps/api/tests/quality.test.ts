import { describe, expect, test } from "bun:test";
import { classifyProblems } from "@/lib/draft.ts";
import { checkQuality, qualityProblems } from "@/lib/quality.ts";
import type { DraftMap } from "@/lib/types.ts";

/** Builds a draft from "source | link | target" lines; concept keys are the labels themselves. */
function draft(lines: string[], root?: string): DraftMap {
	const propositions = lines.map((line) => {
		const [concept, link, to] = line.split("|").map((part) => part.trim()) as [string, string, string];
		return { concept, link, to };
	});
	const labels = [...new Set(propositions.flatMap((p) => [p.concept, p.to]))];
	return { concepts: labels.map((label) => ({ key: label, label })), propositions, root };
}

// The weak map from the team's screenshot (docs/research/concept-map-quality.md §5.1).
const weakBigO = draft([
	"O(1) | memiliki | jumlah tahapan",
	"O(N) | mengikuti | jumlah tahapan",
	"O(N²) | meningkat | jumlah tahapan",
	"perulangan | menghasilkan | jumlah tahapan",
	"Big O notation | menjelaskan | jumlah tahapan",
	"binary search | membutuhkan | data berurut",
	"data berurut | dibutuhkan untuk | O(log N)",
	"binary search | menerapkan | O(log N)",
	"pencarian sekuensial | termasuk | O(N)",
]);

// The passing sketch from §5.5.
const goodBigO = draft(
	[
		"Big O notation | mengukur pertumbuhan | jumlah tahapan",
		"ukuran input n | menentukan | jumlah tahapan",
		"Big O notation | umumnya menyatakan | kasus terburuk",
		"O(1) | tidak bergantung pada | ukuran input n",
		"O(log N) | tumbuh logaritmik terhadap | ukuran input n",
		"O(N) | tumbuh linear terhadap | ukuran input n",
		"O(N²) | tumbuh kuadratik terhadap | ukuran input n",
		"perulangan tunggal | menghasilkan | O(N)",
		"perulangan bersarang | menghasilkan | O(N²)",
		"pencarian sekuensial | berjalan dalam waktu | O(N)",
		"binary search | berjalan dalam waktu | O(log N)",
		"binary search | membutuhkan | data berurut",
		"binary search | membagi dua | ruang pencarian",
		"pencarian sekuensial | memakai | perulangan tunggal",
	],
	"Big O notation",
);

describe("quality rubric (§4.1)", () => {
	test("the hub-shaped Big O map is rejected for the reasons the research note lists", () => {
		const report = checkQuality(weakBigO, null);
		const text = report.hard.join("\n");
		expect(text).toContain("too generic"); // B2: 6/9 Tier B links
		expect(text).toContain('"meningkat" needs a complement'); // B3
		expect(text).toContain('point into "jumlah tahapan"'); // C3: hub
		expect(text).toContain("disconnected"); // C1: binary-search cluster
		expect(text).toContain("root missing"); // C6
	});

	test("the §5.5 sketch passes every hard check", () => {
		const report = checkQuality(goodBigO, null);
		expect(report.hard).toEqual([]);
		expect(report.stats.levels).toBeGreaterThanOrEqual(3);
		expect(report.stats.crossLinks).toBeGreaterThanOrEqual(1);
	});

	test("concept labels must come from the transcript", () => {
		const report = checkQuality(goodBigO, "Big O notation mengukur jumlah tahapan.");
		expect(report.hard.some((problem) => problem.includes("not found in the transcript"))).toBe(true);
	});

	test("repair feedback carries soft warnings only when there are too many", () => {
		const problems = qualityProblems(goodBigO, null);
		expect(problems).toEqual([]);
	});
});

describe("link wording (concept-map notes §3)", () => {
	/** Four propositions, so one bad link is one problem and not also a broken structure. */
	const withLink = (text: string) =>
		checkQuality(
			draft(
				[
					`rekursi | ${text} | base case`,
					"recursive case | menambah | call stack",
					"memoisasi | mempercepat | Fibonacci rekursif",
					"base case | menghentikan | pemanggilan",
				],
				"rekursi",
			),
			null,
		);
	/** Only the problems this link caused; the fixture's own structure problems are noise here. */
	const problems = (text: string) => withLink(text).hard.filter((problem) => problem.includes(text));

	test("a literal translation is rejected with the label that says it in Indonesian", () => {
		expect(problems("mengilustrasikan")).toEqual([
			'proposition "rekursi mengilustrasikan base case" translates the English verb; write "adalah contoh" instead',
		]);
		expect(problems("menggantikan")).toEqual([
			'proposition "rekursi menggantikan base case" translates the English verb; write "dapat diganti dengan" instead',
		]);
	});

	test("a verb phrase may be longer than three words, a full sentence may not", () => {
		// Cañas' own map uses "is the capacity to do" (5 words), so length alone is not the rule: the
		// link must stay a verb phrase whose object is the target concept.
		expect(problems("menghindari perhitungan ulang total")).toEqual([]);
		expect(problems("ini membuat jumlah tahapan tetap sama")).toEqual([
			'proposition link "ini membuat jumlah tahapan tetap sama" is a full sentence; keep it a phrase and move the claim into concepts',
		]);
	});

	test("a clause inside the link is rejected: its object belongs in a concept", () => {
		expect(problems("menampilkan hanya baris yang cocok di kedua tabel")).toEqual([
			'proposition link "menampilkan hanya baris yang cocok di kedua tabel" carries a clause; keep the relation in the link and make its object a concept (e.g. "baris yang cocok")',
		]);
	});

	test("a linking phrase grown past a verb phrase is rejected without a clause marker", () => {
		expect(problems("menampilkan semua baris dari tabel kiri dan")).toEqual([
			'proposition link "menampilkan semua baris dari tabel kiri dan" is 7 words long; a linking phrase is the verb, not the claim — keep the relation and make its object a concept',
		]);
	});

	test("a link that carries its own object is rejected even without a clause marker", () => {
		// The SQL deck's five definitions: "INNER JOIN --menampilkan ...--> JOIN" reads as one long
		// sentence and connects the pair twice. Neither a full sentence nor a clause, yet not a relation.
		const bad = draft([
			"JOIN | memiliki jenis | INNER JOIN",
			"INNER JOIN | menampilkan semua baris dari tabel kiri | JOIN",
		], "JOIN");
		const text = checkQuality(bad, null).hard.join("\n");
		expect(text).toContain("runs back along the pair");
	});

	test("two ordinary relations may face each other; only a definition back to its category is rejected", () => {
		// GROUP BY -> HAVING and HAVING -> GROUP BY are both true ("memfilter grup", "diproses
		// setelah"). The rule is tied to the membership link, not to the pair alone.
		const twoWay = draft([
			"GROUP BY | memfilter grup menggunakan | HAVING",
			"HAVING | diproses setelah | GROUP BY",
			"GROUP BY | mengelompokkan | baris",
			"SELECT | memakai | GROUP BY",
		], "SELECT");
		const text = checkQuality(twoWay, null).hard.join("\n");
		expect(text).not.toContain("runs back along the pair");
	});

	test("the corrected shape passes: the verb stays in the link, the object becomes a concept", () => {
		const good = draft([
			"JOIN | memiliki jenis | INNER JOIN",
			"JOIN | memiliki jenis | LEFT JOIN",
			"INNER JOIN | hanya menampilkan | baris yang cocok",
			"baris yang cocok | terdapat di | kedua tabel",
			"LEFT JOIN | menampilkan | seluruh baris tabel kiri",
		], "JOIN");
		const text = checkQuality(good, null).hard.join("\n");
		expect(text).not.toContain("runs back along the pair");
		expect(text).not.toContain("carries a clause");
		// A category that enumerates its kinds repeats one label on purpose; that is not a warning.
		expect(text).not.toContain("used");
	});

	test("a link that repeats a node label is rejected", () => {
		expect(problems("membutuhkan base case")).toEqual([
			'proposition link "membutuhkan base case" repeats a node label; the link must only name the relation',
		]);
	});

	test("a vague co-variation link is rejected", () => {
		expect(problems("bertambah seiring")).toEqual([
			'proposition "rekursi bertambah seiring base case" names no relation; say what actually changes, e.g. "menambah" or "tumbuh sebanding dengan"',
		]);
	});

	test("a negated co-variation link states invariance and is accepted", () => {
		expect(problems("tidak bertambah seiring")).toEqual([]);
	});

	test("the recommended vocabulary is not rejected", () => {
		for (const link of ["adalah contoh", "dapat diganti dengan", "tumbuh sebanding dengan", "terdiri dari"]) {
			expect(problems(link)).toEqual([]);
		}
	});

	test("the messages reach the relation stage of the repair loop, not the concept stage", () => {
		const feedback = classifyProblems(problems("mengilustrasikan"));
		expect(feedback.relations).toHaveLength(1);
		expect(feedback.concepts).toEqual([]);
	});
});

describe("evidence wording (E2)", () => {
	/** Only the evidence complaint matters here; the fixture is too small to pass the size checks. */
	const flags = (evidence: string, labels: [string, string]) => {
		const report = checkQuality(
			{
				concepts: [
					{ key: "c1", label: labels[0] },
					{ key: "c2", label: labels[1] },
				],
				propositions: [{ concept: "c1", link: "mengukur", to: "c2", evidence }],
			},
			null,
		);
		return report.hard.some((problem) => problem.includes("names neither concept"));
	};

	test("a sentence naming one word of a multi-word concept does name it", () => {
		// A lecturer says "Big O", the concept is "Big O notation": demanding the full phrase flagged
		// evidence that named the concept perfectly well.
		expect(flags("Big O itu mengukur seberapa banyak tahapan yang dilakukan algoritma", ["Big O notation", "jumlah tahapan"])).toBe(false);
	});

	test("a notation label is not judged by its spelling", () => {
		// The lecture says "O N kuadrat", the label says "O(N^2)": no sentence can match both, so the
		// check stays out of it instead of flagging every membership proposition.
		expect(flags("Ada empat yang paling sering: O(1), O(N), O(N kuadrat), dan O(log N).", ["O(N^2)", "Big O notation"])).toBe(false);
	});

	test("a sentence about something else is still flagged", () => {
		expect(flags("Jadi teman-teman harus semangat belajarnya ya", ["inheritance", "reuse kode"])).toBe(true);
	});
});

describe("fan-out for a category (C3)", () => {
	/** A root that starts `out` propositions, each pointing at its own concept. */
	const fanOut = (out: number) => {
		const targets = Array.from({ length: out }, (_, index) => ({ key: `t${index + 1}`, label: `tujuan ${index + 1}` }));
		const report = checkQuality(
			{
				concepts: [{ key: "c1", label: "Big O notation" }, ...targets],
				propositions: targets.map((target) => ({ concept: "c1", link: "menjelaskan", to: target.key })),
			},
			null,
		);
		return report.hard.some((problem) => problem.includes("fan-out"));
	};

	test("a category opening one line per kind is not a fan-out", () => {
		// The reference Big O map: mengukur + four "jenis dari" is five, and a lecturer calls it right.
		expect(fanOut(5)).toBe(false);
		expect(fanOut(6)).toBe(false);
	});

	test("past six it is still a fan-out", () => {
		expect(fanOut(7)).toBe(true);
	});
});

describe("the lecture's enumeration (C7)", () => {
	const lecture = "Jadi ada empat yang paling sering: O(1), O(N), O(N kuadrat), dan O(log N).";
	const concepts = [
		{ key: "c1", label: "Big O notation" },
		{ key: "c2", label: "O(1)" },
		{ key: "c3", label: "O(N)" },
		{ key: "c4", label: "O(N^2)" },
		{ key: "c5", label: "jumlah tahapan" },
	];

	test("kinds that hang only from their effects are flagged", () => {
		// The measured shape of the bad Big O map: each class points at the consequence, never at the
		// category the lecture enumerated.
		const report = checkQuality(
			{
				concepts,
				propositions: [
					{ concept: "c1", link: "mengukur", to: "c5" },
					{ concept: "c2", link: "membuat", to: "c5", evidence: "jumlah tahapan tetap sama" },
					{ concept: "c3", link: "mengikuti", to: "c5", evidence: "jumlah tahapan mengikuti data" },
					{ concept: "c4", link: "meningkat terhadap", to: "c5", evidence: "jumlah tahapan meningkat" },
				],
			},
			lecture,
		);
		expect(report.hard.some((problem) => problem.includes("enumerates kinds of one idea"))).toBe(true);
	});

	test("the same family under its category is accepted", () => {
		const report = checkQuality(
			{
				concepts,
				propositions: [
					{ concept: "c2", link: "jenis dari", to: "c1" },
					{ concept: "c3", link: "jenis dari", to: "c1" },
					{ concept: "c4", link: "jenis dari", to: "c1" },
					{ concept: "c1", link: "mengukur", to: "c5" },
				],
			},
			lecture,
		);
		expect(report.hard.some((problem) => problem.includes("enumerates kinds of one idea"))).toBe(false);
	});

	test("without an enumeration cue the rubric claims nothing", () => {
		const report = checkQuality(
			{ concepts, propositions: [{ concept: "c2", link: "membuat", to: "c5" }] },
			"Big O notation mengukur jumlah tahapan.",
		);
		expect(report.hard.some((problem) => problem.includes("enumerates kinds of one idea"))).toBe(false);
	});
});

describe("one relation, one label (B8)", () => {
	test("two children of one concept may not use two members of the same synonym group", () => {
		const draft = {
			concepts: [
				{ key: "c1", label: "struktur data" },
				{ key: "c2", label: "stack" },
				{ key: "c3", label: "queue" },
				{ key: "c4", label: "array" },
				{ key: "c5", label: "linked list" },
				{ key: "c6", label: "tree" },
			],
			propositions: [
				{ concept: "c2", link: "jenis dari", to: "c1", evidence: "stack adalah jenis dari struktur data" },
				{ concept: "c3", link: "bagian dari", to: "c1", evidence: "queue adalah bagian dari struktur data" },
			],
		};
		const problems = qualityProblems(draft as never, null);
		expect(problems.some((problem) => problem.includes("same relation"))).toBe(true);
	});
});
