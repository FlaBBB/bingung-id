/**
 * Parsing for the drafting pipeline: vendor replies in, typed values out.
 *
 * Pure functions only — no network, no environment. They live in `lib/` because the pipeline and its
 * unit tests own them; the transport that produced the reply lives behind the chat capability in
 * `providers/`.
 */

import type { DraftConcept, DraftProposition } from "@/lib/types.ts";

export function contentToText(content: unknown): string {
	if (typeof content === "string") return content;
	if (Array.isArray(content)) {
		return content
			.map((part) => {
				if (!part || typeof part !== "object") return "";
				const p = part as { type?: string; text?: string };
				return p.type === "text" && typeof p.text === "string" ? p.text : "";
			})
			.join("");
	}
	return "";
}

/** Strip a markdown fence and any prose around the JSON body. */
export function coerceJson(raw: string): unknown {
	let s = raw.trim();
	const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
	if (fence) s = fence[1]!.trim();

	const first = s.indexOf("{");
	const last = s.lastIndexOf("}");
	if (first === -1 || last === -1 || last < first) throw new Error("response contained no JSON object");
	return JSON.parse(s.slice(first, last + 1));
}

export function parseConcepts(value: unknown): DraftConcept[] {
	const v = value as { concepts?: unknown };
	if (!Array.isArray(v.concepts)) throw new Error("JSON is missing concepts[]");

	return v.concepts.map((concept, index) => {
		const o = concept as { key?: unknown; label?: unknown };
		const label = typeof o.label === "string" ? o.label.trim() : "";
		if (!label) throw new Error(`concept ${index + 1} has no label`);
		const key = typeof o.key === "string" && o.key.trim() !== "" ? o.key.trim() : `c${index + 1}`;
		return { key, label };
	});
}

/** Output of the concept stage: the concepts plus, since extract-4, a focus question and a root. */
export type ConceptStage = { concepts: DraftConcept[]; root?: string; focusQuestion?: string };

/** Parses the concept stage; a root that is not one of the concept keys is dropped. */
export function parseConceptStage(value: unknown): ConceptStage {
	const concepts = parseConcepts(value);
	const v = value as { root?: unknown; focusQuestion?: unknown };
	const rootKey = typeof v.root === "string" ? v.root.trim() : "";
	const root = concepts.some((c) => c.key === rootKey) ? rootKey : undefined;
	const focusQuestion =
		typeof v.focusQuestion === "string" && v.focusQuestion.trim() ? v.focusQuestion.trim() : undefined;
	return { concepts, root, focusQuestion };
}

export function parsePropositions(value: unknown, concepts: DraftConcept[]): DraftProposition[] {
	const v = value as { propositions?: unknown };
	if (!Array.isArray(v.propositions)) throw new Error("JSON is missing propositions[]");

	// The model sometimes writes the label ("binary search") where the key ("c4") belongs, and
	// often both at once ("c4: binary search"), which the concept prompt's own JSON example shows.
	// Rejecting that shape threw away an otherwise correct relation stage on every attempt.
	const keys = new Set(concepts.map((concept) => concept.key));
	const keyOfLabel = new Map(concepts.map((concept) => [concept.label.toLowerCase(), concept.key]));
	const resolve = (ref: string) => {
		const trimmed = ref.trim();
		if (keys.has(trimmed)) return trimmed;
		// "c4: binary search" / "c4 - binary search" / "c4 (binary search)".
		const keyed = /^([A-Za-z]\w*)\s*[:\-–(]\s*(.+?)\)?$/.exec(trimmed);
		if (keyed && keys.has(keyed[1]!)) return keyed[1];
		const byLabel = keyOfLabel.get(trimmed.toLowerCase());
		if (byLabel) return byLabel;
		// Last resort: the part after the separator is exactly one of the labels.
		if (keyed) return keyOfLabel.get(keyed[2]!.trim().toLowerCase());
		return undefined;
	};
	return v.propositions.map((proposition, index) => {
		const o = proposition as { concept?: unknown; link?: unknown; to?: unknown; evidence?: unknown };
		const concept = resolve(typeof o.concept === "string" ? o.concept.trim() : "");
		const to = resolve(typeof o.to === "string" ? o.to.trim() : "");
		const link = typeof o.link === "string" ? o.link.trim() : "";
		if (!concept || !to) {
			throw new Error(
				`proposition ${index + 1} references a concept outside the extracted set (${String(o.concept)} → ${String(o.to)}); use only the listed keys`,
			);
		}
		if (link === "") throw new Error(`proposition ${index + 1} has no link`);
		return {
			concept,
			link,
			to,
			evidence: typeof o.evidence === "string" ? o.evidence.trim() : undefined,
		};
	});
}


export function parkUnused(concepts: DraftConcept[], propositions: DraftProposition[]): DraftConcept[] {
	const used = new Set(propositions.flatMap((p) => [p.concept, p.to]));
	return concepts.filter((c) => !used.has(c.key));
}

/** Keys the relation stage could not connect, plus the bridge concepts it proposed for them. */
export type BridgeResult = { concepts: DraftConcept[]; propositions: DraftProposition[]; unresolved: string[] };

/**
 * Reads the bridge stage: rows that declare a new concept ("key" + "label") add it, every row is a
 * proposition, and "unresolved" lists parked keys that still found no honest home.
 */
export function parseBridges(value: unknown, concepts: DraftConcept[]): BridgeResult {
	const v = value as { bridges?: unknown; unresolved?: unknown };
	if (!Array.isArray(v.bridges)) throw new Error("JSON is missing bridges[]");

	const known = new Map(concepts.map((concept) => [concept.key, concept]));
	const added: DraftConcept[] = [];
	const rows = (Array.isArray(v.bridges) ? v.bridges : []) as {
		concept?: unknown;
		link?: unknown;
		to?: unknown;
		key?: unknown;
		label?: unknown;
	}[];
	for (const row of rows) {
		const label = typeof row.label === "string" ? row.label.trim() : "";
		if (label === "") continue;
		const key = typeof row.key === "string" && row.key.trim() !== "" ? row.key.trim() : "";
		if (key === "" || known.has(key)) continue;
		// A bridge reuses an existing label rather than printing the same concept twice on the board.
		if ([...known.values()].some((c) => c.label.toLowerCase() === label.toLowerCase())) continue;
		known.set(key, { key, label });
		added.push({ key, label });
	}

	const merge = (keeper: (row: (typeof rows)[number]) => boolean) => {
		try {
			return parsePropositions(
				{ propositions: rows.filter(keeper) },
				[...known.values()],
			);
		} catch {
			// A bridge row naming a concept that was not accepted is junk, not a reason to lose the
			// whole stage: the repair loop reports the real problems from the map it gets.
			return [] as DraftProposition[];
		}
	};
	// Every row is a proposition, including the one that declares the bridge with "key"/"label".
	const propositions = merge(() => true);
	const grounded = propositions.filter(
		(p) => added.some((c) => c.key === p.concept || c.key === p.to) || added.length === 0,
	);
	const kept = added.filter((c) => grounded.some((p) => p.concept === c.key || p.to === c.key));
	const usedKeys = new Set([...known.keys()]);
	const unresolved = Array.isArray(v.unresolved)
		? v.unresolved
				.filter((k): k is string => typeof k === "string" && usedKeys.has(k.trim()))
				.map((k) => k.trim())
		: [];
	return {
		concepts: kept,
		propositions: kept.length === 0 ? propositions : propositions.filter((p) => kept.some((c) => p.concept === c.key || p.to === c.key)),
		unresolved: unresolved.filter((k) => !kept.some((c) => c.key === k)),
	};
}
