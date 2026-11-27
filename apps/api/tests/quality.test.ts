import { describe, expect, test } from "bun:test";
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
