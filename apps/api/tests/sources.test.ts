import { describe, expect, test } from "bun:test";
import {
	describeSources,
	parseSources,
	renderSources,
	renderSourceBlock,
	workingSet,
	type Source,
	type SourceLimits,
} from "@/lib/sources.ts";

const limits: SourceLimits = { maxInputChars: 256_000, maxWorkingChars: 60_000, maxSources: 6, maxSourceChars: 200_000 };
const mk = (id: string, kind: Source["kind"], chars: number, label = id): Source => ({ id, kind, label, text: "k".repeat(chars) });

describe("request sources", () => {
	test("ids are assigned in the order the learner attached them", () => {
		const parsed = parseSources({ sources: [{ kind: "audio", label: "a.webm", text: "aaa" }, { kind: "pdf", label: "b.pdf", text: "bbb" }] }, limits);
		if ("status" in parsed) throw new Error(parsed.error);
		expect(parsed.sources.map((s) => s.id)).toEqual(["s1", "s2"]);
		expect(parsed.totalChars).toBe(6);
	});

	test("the three kinds are accepted", () => {
		const parsed = parseSources({ sources: [
			{ kind: "audio", label: "a", text: "x" },
			{ kind: "pdf", label: "b", text: "y" },
			{ kind: "text", label: "c", text: "z" },
		] }, limits);
		if ("status" in parsed) throw new Error(parsed.error);
		expect(parsed.sources.map((s) => s.kind)).toEqual(["audio", "pdf", "text"]);
	});

	test("the old single-transcript body is told the new shape", () => {
		const parsed = parseSources({ transcript: "a lecture" }, limits);
		expect("status" in parsed && parsed.status).toBe(400);
		expect("hint" in parsed && parsed.hint).toContain("sources");
	});

	test("an empty request is a sentence, not an empty pipeline run", () => {
		expect(parseSources({ sources: [] }, limits)).toMatchObject({ status: 400 });
		expect(parseSources({ sources: [{ kind: "text", label: "x", text: "   " }] }, limits)).toMatchObject({ status: 400 });
	});

	test("an unknown kind names the usable ones", () => {
		const parsed = parseSources({ sources: [{ kind: "video", label: "x", text: "y" }] }, limits);
		// The message names every kind the route accepts, so a client sees the new ones too.
		expect("error" in parsed && parsed.error).toContain("audio, pdf, text, image, docx, pptx");
	});

	test("input over the request cap is refused with the real number", () => {
		const big = "k".repeat(limits.maxInputChars + 1);
		expect(parseSources({ sources: [{ kind: "text", label: "x", text: big }] }, limits)).toMatchObject({ status: 413 });
	});

	test("more sources than allowed is refused", () => {
		const many = Array.from({ length: limits.maxSources + 1 }, () => ({ kind: "text", label: "x", text: "y" }));
		expect(parseSources({ sources: many }, limits)).toMatchObject({ status: 400 });
	});
});

describe("working set keeps the build focused", () => {
	test("material under the working cap is used whole", () => {
		const sources = [mk("s1", "audio", 10_000), mk("s2", "pdf", 5_000)];
		const set = workingSet(sources, limits);
		expect(set.truncated).toBe(false);
		expect(set.chars).toBe(15_000);
	});

	test("material over the working cap is cut to it, and says so", () => {
		const sources = [mk("s1", "audio", 150_000), mk("s2", "pdf", 50_000)];
		const set = workingSet(sources, limits);
		expect(set.truncated).toBe(true);
		expect(set.chars).toBeLessThanOrEqual(limits.maxWorkingChars);
		expect(set.chars).toBeGreaterThan(limits.maxWorkingChars * 0.95);
	});

	test("one huge source does not squeeze out the small one that explains it", () => {
		const sources = [mk("s1", "audio", 249_000), mk("s2", "pdf", 1_000)];
		const set = workingSet(sources, limits);
		const pdf = set.sources.find((s) => s.id === "s2")!;
		expect(pdf.text.length).toBe(1_000);
		expect(set.sources.find((s) => s.id === "s1")!.text.length).toBeGreaterThan(50_000);
	});

	test("every source survives the cut, in the learner's order", () => {
		const sources = [mk("s1", "audio", 200_000), mk("s2", "pdf", 2_000), mk("s3", "text", 900)];
		const set = workingSet(sources, limits);
		expect(set.sources.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
		for (const source of set.sources) expect(source.text.length).toBeGreaterThan(0);
	});
});

describe("prompt material keeps sources apart", () => {
	test("each source is a labelled fenced block", () => {
		const block = renderSourceBlock({ id: "s2", kind: "pdf", label: "week6.pdf", text: "hello" });
		expect(block).toContain('SOURCE s2 (pdf: week6.pdf):');
		expect(block).toContain('"""');
	});

	test("blocks never merge into one run of text", () => {
		const rendered = renderSources([mk("s1", "audio", 3, "a.webm"), mk("s2", "pdf", 3, "b.pdf")]);
		expect(rendered).toContain("SOURCE s1");
		expect(rendered).toContain("SOURCE s2");
		expect(rendered.split('"""').length).toBe(5);
	});

	test("the reply summary names the kinds", () => {
		expect(describeSources([mk("s1", "audio", 100), mk("s2", "pdf", 50)])).toContain("2 sources (audio, pdf)");
	});
});

describe("grounding is checked per source, not against the blob", async () => {
	const { pruneUngrounded } = await import("@/lib/kit.ts");
	// Normalised exactly as grounding normalises: lowercase, letters and digits only.
	const audio = { id: "s1", normalised: "rekursimemanggildirinyasendiridalambasiskasus" };
	const pdf = { id: "s2", normalised: "stack dan queue adalah struktur data linear" };
	const material = { kind: "sources" as const, sources: [audio, pdf] };

	const draft = {
		concepts: [
			{ key: "c1", label: "Rekursi" },
			{ key: "c2", label: "basis kasus" },
			{ key: "c3", label: "Stack" },
		],
		propositions: [
			{ concept: "c1", link: "memakai", to: "c2", evidence: "rekursi memanggil dirinya sendiri dalam basis kasus" },
			// c2 lives in the audio; c1->c2 is stated there, so it survives.
			// Both labels occur in the request, but in two different sources: the slides never relate them.
			{ concept: "c3", link: "dibahas bersamaan dengan", to: "c2", evidence: "stack dibahas bersamaan dengan basis kasus" },
		],
	};

	test("a span that exists in the request but in no single source is dropped", () => {
		const { draft: pruned, dropped } = pruneUngrounded(draft, material);
		const kept = pruned.propositions.map((p) => `${p.concept}->${p.to}`);
		expect(kept).toContain("c1->c2");
		expect(kept).not.toContain("c3->c2");
		expect(dropped).toHaveLength(1);
	});

	test("the same draft against one concatenated string would have been accepted", () => {
		const blob = `${audio.normalised} ${pdf.normalised}`;
		const { draft: pruned } = pruneUngrounded(
			{ ...draft, propositions: [draft.propositions[1]!] },
			blob,
		);
		// Against one concatenated blob both labels are present somewhere, so the invented relation is
		// kept; with per-source material it is dropped. That difference is the reason for this module.
		expect(pruned.propositions).toHaveLength(1);
	});
});
