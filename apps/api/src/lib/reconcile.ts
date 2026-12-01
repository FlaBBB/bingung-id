import type { DraftConcept, Provenance } from "@/lib/types.ts";

/**
 * Applies the reconciliation reply to the extracted concepts.
 *
 * A rewrite is only taken when it is defensible, because a confident wrong "correction" teaches
 * a misconception exactly like a copied typo does. The guards are deterministic and cheap:
 *
 *  - below MIN_CONFIDENCE the term is left alone (the model says so itself);
 *  - the canonical form must be 1-4 words, non-empty, and different from what was there;
 *  - it must not collide with another concept on the board (two boxes with one label);
 *  - a rewrite of a term the model also calls "unresolved" is dropped.
 *
 * Everything kept is marked `corrected`, with the original spelling and the reason kept beside it
 * so the UI can be honest about what was not a quote.
 */

export const MIN_CONFIDENCE = 0.85;

export type Rewrite = { key: string; canonical: string; confidence: number; reason: string; basis: string };

export function parseRewrites(value: unknown): Rewrite[] {
	const v = value as { terms?: unknown };
	if (!Array.isArray(v.terms)) throw new Error("JSON is missing terms[]");
	return v.terms
		.map((raw) => raw as { key?: unknown; canonical?: unknown; confidence?: unknown; reason?: unknown; basis?: unknown })
		.filter(
			(term): term is { key: string; canonical: string; confidence: number; reason?: unknown; basis?: unknown } =>
				typeof term.key === "string" && typeof term.canonical === "string" && typeof term.confidence === "number",
		)
		.map((term) => ({
			key: term.key.trim(),
			canonical: term.canonical.trim(),
			confidence: term.confidence,
			reason: typeof term.reason === "string" ? term.reason.trim() : "",
			basis: typeof term.basis === "string" ? term.basis.trim() : "knowledge",
		}));
}

export type ReconcileResult = {
	concepts: DraftConcept[];
	applied: { key: string; from: string; to: string; reason: string }[];
	rejected: { key: string; canonical: string; why: string }[];
};

export function applyRewrites(
	concepts: DraftConcept[],
	rewrites: Rewrite[],
	unresolved: string[] = [],
): ReconcileResult {
	const byKey = new Map(concepts.map((c) => [c.key, c]));
	const labels = new Set(concepts.map((c) => c.label.toLowerCase()));
	const blocked = new Set(unresolved.map((k) => k.trim()));
	const applied: ReconcileResult["applied"] = [];
	const rejected: ReconcileResult["rejected"] = [];
	const out = concepts.map((c) => ({ ...c }));

	for (const rewrite of rewrites) {
		const target = byKey.get(rewrite.key);
		const why = (text: string) => rejected.push({ key: rewrite.key, canonical: rewrite.canonical, why: text });
		if (!target) {
			why("unknown key");
			continue;
		}
		if (blocked.has(rewrite.key)) {
			why("listed as unresolved in the same reply");
			continue;
		}
		if (rewrite.confidence < MIN_CONFIDENCE) {
			why(`confidence ${rewrite.confidence} < ${MIN_CONFIDENCE}`);
			continue;
		}
		const words = rewrite.canonical.split(/\s+/).filter(Boolean);
		if (rewrite.canonical === "" || words.length > 4) {
			why("canonical form is empty or longer than 4 words");
			continue;
		}
		if (rewrite.canonical.toLowerCase() === target.label.toLowerCase()) {
			why("same as the original");
			continue;
		}
		if (labels.has(rewrite.canonical.toLowerCase())) {
			why("label already used by another concept");
			continue;
		}

		labels.delete(target.label.toLowerCase());
		labels.add(rewrite.canonical.toLowerCase());
		const slot = out.find((c) => c.key === rewrite.key)!;
		slot.provenance = "corrected";
		slot.asWritten = target.label;
		slot.note = rewrite.reason || rewrite.basis;
		slot.label = rewrite.canonical;
		applied.push({ key: rewrite.key, from: target.label, to: rewrite.canonical, reason: slot.note! });
	}

	return { concepts: out, applied, rejected };
}

/** True when a label can be quoted as the lecturer's own words (E1 grounding may police it). */
export const isQuoted = (provenance: Provenance | undefined) => provenance === undefined || provenance === "source";
